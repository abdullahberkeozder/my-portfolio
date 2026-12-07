package io.github.abdullahberkeozder.finflow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class BulkImportIntegrationTest {

    private static final String CSV_HEADER =
            "Customer ID,First Name,Last Name,National ID,Email,Phone,Birth Date,Created Date\n";

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    private String demoLogin(String email) throws Exception {
        MvcResult loginRes = mvc.perform(post("/api/v1/auth/demo-login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(loginRes.getResponse().getContentAsString()).get("basicToken").asText();
    }

    private JsonNode pollUntilTerminal(String token, String jobId, Set<String> expectedTerminalStatuses) throws Exception {
        Instant deadline = Instant.now().plus(Duration.ofSeconds(10));
        while (Instant.now().isBefore(deadline)) {
            MvcResult pollRes = mvc.perform(get("/api/v1/imports/{jobId}", jobId)
                            .header("Authorization", token))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode job = objectMapper.readTree(pollRes.getResponse().getContentAsString());
            String status = job.get("status").asText();
            if ("COMPLETED".equals(status) || "PARTIALLY_COMPLETED".equals(status) || "FAILED".equals(status)) {
                assertThat(expectedTerminalStatuses)
                        .withFailMessage("Unexpected terminal status %s (failureSummary=%s)",
                                status, job.path("failureSummary").asText())
                        .contains(status);
                return job;
            }
            Thread.sleep(50);
        }
        throw new AssertionError("Import job " + jobId + " did not reach a terminal status within 10 seconds");
    }

    @Test
    void mixedCsvImportPersistsValidRowsLogsErrorsExportsCsvAndSupportsFiltering() throws Exception {
        String token = demoLogin("alex@finflow.demo");

        String csv = CSV_HEADER
                + "CUST-IMP-001,Deniz,Yilmaz,30000000182,deniz.yilmaz@example.com,+905321112233,1990-04-12,2026-01-10T09:15:00Z\n"
                + "CUST-IMP-002,Elif,Kaya,30000000250,Elif.Kaya@Example.com,+90 533 222 33 44,15.08.1993,2026-01-11\n"
                + "CUST-IMP-003,\"Can, Mert\",Demir,30000000328,can.demir@example.com,05343334455,1988-11-23,2026-01-12T14:00:00Z\n"
                + "CUST-IMP-004,Bad,,10000000145,not-an-email,+905354445566,1995-03-20,2026-01-13\n"
                + "CUST-IMP-005,Invalid, ,12345678901,bad@@email,+905365556677,1996-07-01,2026-01-14\n"
                + "CUST-IMP-006,Duplicate,Intra,30000000182,dup.intra@example.com,+905376667788,1991-02-02,2026-01-15\n"
                + "CUST-IMP-007,Alex,Existing,30000000496,alex@finflow.demo,+905387778899,1985-06-15,2026-01-16\n";

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "mixed-customers.csv",
                "text/csv",
                csv.getBytes(StandardCharsets.UTF_8)
        );

        MvcResult uploadRes = mvc.perform(multipart("/api/v1/imports")
                        .file(file)
                        .header("Authorization", token))
                .andExpect(status().isAccepted())
                .andReturn();

        String jobId = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get("id").asText();

        JsonNode completedJob = pollUntilTerminal(token, jobId, Set.of("PARTIALLY_COMPLETED"));
        assertThat(completedJob.get("totalRows").asLong()).isEqualTo(7L);
        assertThat(completedJob.get("succeededRows").asLong()).isEqualTo(3L);
        assertThat(completedJob.get("failedRows").asLong()).isEqualTo(2L);
        assertThat(completedJob.get("duplicateRows").asLong()).isEqualTo(2L);

        List<Map<String, Object>> persisted = jdbc.queryForList(
                "SELECT external_customer_id, onboarding_source, email FROM customers WHERE import_job_id = ? ORDER BY external_customer_id",
                UUID.fromString(jobId)
        );
        assertThat(persisted).hasSize(3);
        assertThat(persisted)
                .extracting(r -> (String) r.get("external_customer_id"))
                .containsExactly("CUST-IMP-001", "CUST-IMP-002", "CUST-IMP-003");
        assertThat(persisted)
                .extracting(r -> (String) r.get("onboarding_source"))
                .containsOnly("BULK_CSV");

        // All 4 errors returned with row numbers and reasons
        MvcResult errorsRes = mvc.perform(get("/api/v1/imports/{jobId}/errors", jobId)
                        .header("Authorization", token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode errorsJson = objectMapper.readTree(errorsRes.getResponse().getContentAsString());
        assertThat(errorsJson.get("totalCount").asLong()).isEqualTo(4L);
        JsonNode items = errorsJson.get("items");
        assertThat(items).hasSize(4);
        assertThat(items.get(0).get("rowNumber").asLong()).isEqualTo(4L);
        assertThat(items.get(0).get("errorType").asText()).isEqualTo("VALIDATION");
        assertThat(items.get(0).get("errorMessage").asText())
                .contains("Last Name is required")
                .contains("Invalid National ID")
                .contains("Invalid Email format");
        assertThat(items.get(1).get("rowNumber").asLong()).isEqualTo(5L);
        assertThat(items.get(1).get("errorType").asText()).isEqualTo("VALIDATION");
        assertThat(items.get(2).get("rowNumber").asLong()).isEqualTo(6L);
        assertThat(items.get(2).get("errorType").asText()).isEqualTo("DUPLICATE");
        assertThat(items.get(2).get("errorMessage").asText()).contains("National ID");
        assertThat(items.get(3).get("rowNumber").asLong()).isEqualTo(7L);
        assertThat(items.get(3).get("errorType").asText()).isEqualTo("DUPLICATE");
        assertThat(items.get(3).get("errorMessage").asText()).contains("Email");

        // Filtered ?errorType=DUPLICATE returns 2 errors
        MvcResult dupErrorsRes = mvc.perform(get("/api/v1/imports/{jobId}/errors", jobId)
                        .header("Authorization", token)
                        .param("errorType", "DUPLICATE"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode dupErrorsJson = objectMapper.readTree(dupErrorsRes.getResponse().getContentAsString());
        assertThat(dupErrorsJson.get("totalCount").asLong()).isEqualTo(2L);
        assertThat(dupErrorsJson.get("items")).hasSize(2);
        assertThat(dupErrorsJson.get("items").get(0).get("rowNumber").asLong()).isEqualTo(6L);
        assertThat(dupErrorsJson.get("items").get(1).get("rowNumber").asLong()).isEqualTo(7L);

        // CSV Export streams 200 text/csv with expected rows and reasons
        MvcResult asyncExport = mvc.perform(get("/api/v1/imports/{jobId}/errors/export.csv", jobId)
                        .header("Authorization", token))
                .andExpect(request().asyncStarted())
                .andReturn();
        MvcResult exportRes = mvc.perform(asyncDispatch(asyncExport))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        org.hamcrest.Matchers.containsString("import-errors-")))
                .andReturn();

        String exportedCsv = exportRes.getResponse().getContentAsString();
        assertThat(exportedCsv)
                .startsWith("RowNumber,ErrorType,CustomerID,ErrorMessage,RawRecord\n")
                .contains("4,\"VALIDATION\",\"CUST-IMP-004\"")
                .contains("5,\"VALIDATION\",\"CUST-IMP-005\"")
                .contains("6,\"DUPLICATE\",\"CUST-IMP-006\"")
                .contains("7,\"DUPLICATE\",\"CUST-IMP-007\"")
                .contains("Invalid National ID")
                .contains("already registered in central database");
    }

    @Test
    void concurrentOverlappingUploadsDeduplicateCleanlyWithoutExceptions() throws Exception {
        String token = demoLogin("alex@finflow.demo");

        String csvA = CSV_HEADER
                + "CONC-001,Arda,Aydin,40000000150,conc001@example.com,+905321000001,1991-01-01,2026-02-01T10:00:00Z\n"
                + "CONC-002,Bora,Celik,40000000228,conc002@example.com,+905321000002,1992-02-02,2026-02-01T10:00:00Z\n"
                + "CONC-003,Ceren,Demir,40000000396,conc003@example.com,+905321000003,1993-03-03,2026-02-01T10:00:00Z\n"
                + "CONC-004,Derya,Ergin,40000000464,conc004@example.com,+905321000004,1994-04-04,2026-02-01T10:00:00Z\n";

        String csvB = CSV_HEADER
                + "CONC-005,Emre,Fidan,50000000128,conc005@example.com,+905321000005,1995-05-05,2026-02-01T10:00:00Z\n"
                + "CONC-002,Bora,Celik,40000000228,conc002@example.com,+905321000002,1992-02-02,2026-02-01T10:00:00Z\n"
                + "CONC-003,Ceren,Demir,40000000396,conc003@example.com,+905321000003,1993-03-03,2026-02-01T10:00:00Z\n"
                + "CONC-006,Fatma,Gunes,50000000296,conc006@example.com,+905321000006,1996-06-06,2026-02-01T10:00:00Z\n";

        MockMultipartFile fileA = new MockMultipartFile("file", "conc-a.csv", "text/csv", csvA.getBytes(StandardCharsets.UTF_8));
        MockMultipartFile fileB = new MockMultipartFile("file", "conc-b.csv", "text/csv", csvB.getBytes(StandardCharsets.UTF_8));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch gate = new CountDownLatch(1);
        try {
            Future<String> jobAFuture = pool.submit(() -> {
                gate.await();
                MvcResult res = mvc.perform(multipart("/api/v1/imports").file(fileA).header("Authorization", token))
                        .andExpect(status().isAccepted())
                        .andReturn();
                return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
            });
            Future<String> jobBFuture = pool.submit(() -> {
                gate.await();
                MvcResult res = mvc.perform(multipart("/api/v1/imports").file(fileB).header("Authorization", token))
                        .andExpect(status().isAccepted())
                        .andReturn();
                return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
            });

            gate.countDown();
            String jobAId = jobAFuture.get(10, TimeUnit.SECONDS);
            String jobBId = jobBFuture.get(10, TimeUnit.SECONDS);

            JsonNode jobA = pollUntilTerminal(token, jobAId, Set.of("COMPLETED", "PARTIALLY_COMPLETED"));
            JsonNode jobB = pollUntilTerminal(token, jobBId, Set.of("COMPLETED", "PARTIALLY_COMPLETED"));

            long totalSucceeded = jobA.get("succeededRows").asLong() + jobB.get("succeededRows").asLong();
            long totalDuplicates = jobA.get("duplicateRows").asLong() + jobB.get("duplicateRows").asLong();
            long totalFailed = jobA.get("failedRows").asLong() + jobB.get("failedRows").asLong();

            assertThat(totalSucceeded).isEqualTo(6L);
            assertThat(totalDuplicates).isEqualTo(2L);
            assertThat(totalFailed).isZero();

            List<String> insertedIds = jdbc.queryForList(
                    "SELECT external_customer_id FROM customers WHERE external_customer_id IN ('CONC-001','CONC-002','CONC-003','CONC-004','CONC-005','CONC-006') ORDER BY external_customer_id",
                    String.class
            );
            assertThat(insertedIds).containsExactly("CONC-001", "CONC-002", "CONC-003", "CONC-004", "CONC-005", "CONC-006");

            Integer dupErrorCount = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM import_job_errors WHERE job_id IN (?, ?) AND error_type = 'DUPLICATE'",
                    Integer.class,
                    UUID.fromString(jobAId),
                    UUID.fromString(jobBId)
            );
            assertThat(dupErrorCount).isEqualTo(2);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void rejectsCsvWithInvalidHeaderSynchronously() throws Exception {
        String token = demoLogin("alex@finflow.demo");
        String badCsv = "Wrong,Header,Columns,TCKN,Email,Phone,BirthDate,CreatedDate\n"
                + "CUST-BAD-1,Deniz,Yilmaz,30000000182,deniz@example.com,+905321112233,1990-01-01,2026-01-01\n";

        MockMultipartFile badFile = new MockMultipartFile(
                "file",
                "bad-header.csv",
                "text/csv",
                badCsv.getBytes(StandardCharsets.UTF_8)
        );

        mvc.perform(multipart("/api/v1/imports")
                        .file(badFile)
                        .header("Authorization", token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_CSV_HEADER"));
    }
}
