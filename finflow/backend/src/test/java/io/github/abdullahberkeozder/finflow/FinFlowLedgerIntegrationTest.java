package io.github.abdullahberkeozder.finflow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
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

    @Test
    void demoLoginIdempotentTransferAndCsvExportWorkEndToEnd() throws Exception {
        MvcResult loginRes = mvc.perform(post("/api/v1/auth/demo-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"alex@finflow.demo\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String token = objectMapper.readTree(loginRes.getResponse().getContentAsString()).get("basicToken").asText();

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

        // CSV Export works
        mvc.perform(get("/api/v1/accounts/{id}/transactions/export.csv", alexUsdId)
                        .header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("finflow-transactions.csv")));
    }
}
