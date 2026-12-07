package io.github.abdullahberkeozder.finflow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class FinFlowLedgerIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("finflow_test")
            .withUsername("finflow")
            .withPassword("finflow_test_pass");

    @DynamicPropertySource
    static void dbProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("finflow.demo.seed-enabled", () -> "true");
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    private String adminBasicAuth() {
        return "Basic " + Base64.getEncoder().encodeToString("operator:finflow-admin-2026".getBytes(StandardCharsets.UTF_8));
    }

    private String demoLogin(String email) throws Exception {
        MvcResult loginRes = mvc.perform(post("/api/v1/auth/demo-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(loginRes.getResponse().getContentAsString()).get("basicToken").asText();
    }

    @Test
    void demoLoginIdempotentTransferAndCsvExportWorkEndToEnd() throws Exception {
        String token = demoLogin("alex@finflow.demo");
        MvcResult accountsRes = mvc.perform(get("/api/v1/accounts").header("Authorization", token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode accounts = objectMapper.readTree(accountsRes.getResponse().getContentAsString());
        assertThat(accounts.size()).isGreaterThanOrEqualTo(2);
        String alexUsdId = accounts.get(0).get("id").asText();

        String key = "test-transfer-" + UUID.randomUUID();
        String payload = """
                {
                  "sourceAccountId": "%s",
                  "targetAccountNumber": "FF-USD-4582-01",
                  "amount": 50.00,
                  "category": "Transfer",
                  "description": "Integration test transfer"
                }
                """.formatted(alexUsdId);

        // First call -> 201 Created
        MvcResult first = mvc.perform(post("/api/v1/transfers")
                        .header("Authorization", token)
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andReturn();
        String txId = objectMapper.readTree(first.getResponse().getContentAsString()).get("id").asText();

        // Exact replay -> 200 OK with same transaction id
        MvcResult replay = mvc.perform(post("/api/v1/transfers")
                        .header("Authorization", token)
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(replay.getResponse().getContentAsString()).get("id").asText()).isEqualTo(txId);

        // Same key with different payload -> 409 Conflict
        String conflictPayload = payload.replace("50.00", "75.00");
        mvc.perform(post("/api/v1/transfers")
                        .header("Authorization", token)
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(conflictPayload))
                .andExpect(status().isConflict());

        // Type + minAmount + maxAmount filters + CSV Export
        mvc.perform(get("/api/v1/accounts/{id}/transactions", alexUsdId)
                        .header("Authorization", token)
                        .param("type", "TRANSFER")
                        .param("minAmount", "10.00")
                        .param("maxAmount", "500.00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].type").value("TRANSFER"));

        mvc.perform(get("/api/v1/accounts/{id}/transactions/export.csv", alexUsdId)
                        .header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("finflow-transactions.csv")));
    }

    @Test
    void failedTransactionsAreAuditedLedgerIsImmutableAndReportTracksStats() throws Exception {
        String token = demoLogin("alex@finflow.demo");
        String alexUsdId = "11111111-aaaa-1111-1111-111111111111";

        // Attempt withdrawal exceeding balance -> 422 + durable FAILED audit record
        mvc.perform(post("/api/v1/accounts/{id}/withdrawals", alexUsdId)
                        .header("Authorization", token)
                        .header("Idempotency-Key", "fail-test-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\": 9999999.00, \"category\": \"Shopping\", \"description\": \"Overdraft attempt\"}"))
                .andExpect(status().isUnprocessableEntity());

        // Account report includes failedCount >= 1
        mvc.perform(get("/api/v1/accounts/{id}/reports", alexUsdId)
                        .header("Authorization", token)
                        .param("groupBy", "day")
                        .param("days", "30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.failedCount").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.succeededCount").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        // Database-level immutability trigger blocks DELETE on transactions
        assertThatThrownBy(() -> jdbc.update("DELETE FROM transactions"))
                .isInstanceOf(DataAccessException.class);
    }

    @Test
    void concurrentOpposingTransfersPreserveTotalBalanceWithoutDeadlocks() throws Exception {
        String alexToken = demoLogin("alex@finflow.demo");
        String sarahToken = demoLogin("sarah@finflow.demo");

        Long initialTotal = jdbc.queryForObject(
                "SELECT SUM(balance_minor) FROM accounts WHERE id IN ('11111111-aaaa-1111-1111-111111111111', '22222222-aaaa-2222-2222-222222222222')",
                Long.class
        );

        ExecutorService pool = Executors.newFixedThreadPool(8);
        CountDownLatch startGate = new CountDownLatch(1);
        var futures = new java.util.ArrayList<Future<Integer>>();

        for (int i = 0; i < 10; i++) {
            final boolean alexToSarah = (i % 2 == 0);
            futures.add(pool.submit(() -> {
                startGate.await();
                String body = """
                        {
                          "sourceAccountId": "%s",
                          "targetAccountNumber": "%s",
                          "amount": 10.00,
                          "category": "Transfer",
                          "description": "Concurrent stress transfer"
                        }
                        """.formatted(
                        alexToSarah ? "11111111-aaaa-1111-1111-111111111111" : "22222222-aaaa-2222-2222-222222222222",
                        alexToSarah ? "FF-USD-4582-01" : "FF-USD-4289-01"
                );
                return mvc.perform(post("/api/v1/transfers")
                                .header("Authorization", alexToSarah ? alexToken : sarahToken)
                                .header("Idempotency-Key", "conc-" + UUID.randomUUID())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(body))
                        .andReturn()
                        .getResponse()
                        .getStatus();
            }));
        }

        startGate.countDown();
        for (Future<Integer> f : futures) {
            assertThat(f.get(15, TimeUnit.SECONDS)).isEqualTo(201);
        }
        pool.shutdown();

        Long finalTotal = jdbc.queryForObject(
                "SELECT SUM(balance_minor) FROM accounts WHERE id IN ('11111111-aaaa-1111-1111-111111111111', '22222222-aaaa-2222-2222-222222222222')",
                Long.class
        );
        assertThat(finalTotal).isEqualTo(initialTotal);
    }

    @Test
    void adminCustomerManagementAccountStatusAndSystemReportWork() throws Exception {
        String adminAuth = adminBasicAuth();

        mvc.perform(get("/api/v1/customers").header("Authorization", adminAuth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));

        mvc.perform(get("/api/v1/reports/system").header("Authorization", adminAuth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCustomers").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)))
                .andExpect(jsonPath("$.totalAccounts").value(org.hamcrest.Matchers.greaterThanOrEqualTo(4)));

        // Freeze and re-activate an account
        String alexToken = demoLogin("alex@finflow.demo");
        String alexTryId = "11111111-bbbb-1111-1111-111111111111";
        mvc.perform(patch("/api/v1/accounts/{id}/status", alexTryId)
                        .header("Authorization", alexToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\": \"FROZEN\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FROZEN"));

        // Deposit on frozen account fails with 422
        mvc.perform(post("/api/v1/accounts/{id}/deposits", alexTryId)
                        .header("Authorization", alexToken)
                        .header("Idempotency-Key", "frozen-dep-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\": 10.00}"))
                .andExpect(status().isUnprocessableEntity());

        // Reactivate
        mvc.perform(patch("/api/v1/accounts/{id}/status", alexTryId)
                        .header("Authorization", alexToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\": \"ACTIVE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));
    }
}
