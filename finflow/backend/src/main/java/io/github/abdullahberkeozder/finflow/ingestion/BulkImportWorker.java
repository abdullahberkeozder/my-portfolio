package io.github.abdullahberkeozder.finflow.ingestion;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Array;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Service
public class BulkImportWorker {
    private static final Logger log = LoggerFactory.getLogger(BulkImportWorker.class);
    private static final int BUFFER_SIZE = 65_536;

    private final JdbcTemplate jdbc;
    private final long maxRows;
    private final int chunkSize;

    public BulkImportWorker(
            JdbcTemplate jdbc,
            @Value("${finflow.ingestion.max-rows:1000000}") long maxRows,
            @Value("${finflow.ingestion.chunk-size:2500}") int chunkSize
    ) {
        this.jdbc = jdbc;
        this.maxRows = maxRows;
        this.chunkSize = Math.max(100, chunkSize);
    }

    private record ErrorEntry(
            long rowNumber,
            String errorType,
            String externalCustomerId,
            String errorMessage,
            String rawRecord
    ) {}

    private record ExistingMatches(
            Map<String, UUID> byCustomerId,
            Map<String, UUID> byNationalId,
            Map<String, UUID> byEmail
    ) {}

    @Async("bulkImportExecutor")
    public void processFileAsync(UUID jobId, Path tempFile) {
        try {
            long totalRows = countDataRows(tempFile);
            if (totalRows == 0) {
                markFailed(jobId, "CSV file contains no customer rows.");
                return;
            }
            if (totalRows > maxRows) {
                markFailed(jobId, "Row count (" + totalRows + ") exceeds maximum limit of " + maxRows + ".");
                return;
            }

            jdbc.update(
                    "UPDATE import_jobs SET status = 'PROCESSING', total_rows = ?, started_at = NOW() WHERE id = ?",
                    totalRows, jobId
            );

            long processedTotal = 0;
            long succeededTotal = 0;
            long failedTotal = 0;
            long duplicateTotal = 0;

            try (BufferedReader reader = Files.newBufferedReader(tempFile, StandardCharsets.UTF_8)) {
                // Skip header row (already validated synchronously on upload)
                reader.readLine();

                List<CsvCustomerRowParser.ParsedRowResult> chunk = new ArrayList<>(chunkSize);
                long rowNumber = 1; // 1-based data row number (line 2 in file)
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.isBlank()) {
                        continue;
                    }
                    chunk.add(CsvCustomerRowParser.parse(rowNumber, line));
                    rowNumber++;

                    if (chunk.size() >= chunkSize) {
                        ChunkOutcome outcome = flushChunk(jobId, chunk);
                        processedTotal += outcome.processed();
                        succeededTotal += outcome.succeeded();
                        failedTotal += outcome.failed();
                        duplicateTotal += outcome.duplicates();
                        updateProgress(jobId, processedTotal, succeededTotal, failedTotal, duplicateTotal);
                        chunk.clear();
                    }
                }

                if (!chunk.isEmpty()) {
                    ChunkOutcome outcome = flushChunk(jobId, chunk);
                    processedTotal += outcome.processed();
                    succeededTotal += outcome.succeeded();
                    failedTotal += outcome.failed();
                    duplicateTotal += outcome.duplicates();
                    updateProgress(jobId, processedTotal, succeededTotal, failedTotal, duplicateTotal);
                }
            }

            String finalStatus;
            String summary = null;
            if (succeededTotal == totalRows) {
                finalStatus = "COMPLETED";
            } else if (succeededTotal > 0) {
                finalStatus = "PARTIALLY_COMPLETED";
            } else {
                finalStatus = "FAILED";
                summary = "All records failed validation or duplicate checks.";
            }

            jdbc.update(
                    """
                    UPDATE import_jobs
                    SET status = ?, processed_rows = ?, succeeded_rows = ?, failed_rows = ?, duplicate_rows = ?,
                        failure_summary = ?, completed_at = NOW()
                    WHERE id = ?
                    """,
                    finalStatus, processedTotal, succeededTotal, failedTotal, duplicateTotal, summary, jobId
            );
            log.info("Import job {} finished with status={} total={} succeeded={} duplicates={} failed={}",
                    jobId, finalStatus, processedTotal, succeededTotal, duplicateTotal, failedTotal);
        } catch (Exception ex) {
            log.error("Import job {} failed unexpectedly", jobId, ex);
            String msg = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
            if (msg.length() > 480) msg = msg.substring(0, 480);
            markFailed(jobId, "Unexpected processing error: " + msg);
        } finally {
            try {
                Files.deleteIfExists(tempFile);
            } catch (IOException ignored) {
            }
        }
    }

    private record ChunkOutcome(long processed, long succeeded, long failed, long duplicates) {}

    private ChunkOutcome flushChunk(UUID jobId, List<CsvCustomerRowParser.ParsedRowResult> chunk) {
        List<ErrorEntry> errors = new ArrayList<>();
        List<CsvCustomerRowParser.ValidCustomerRow> intraClean = new ArrayList<>(chunk.size());

        Set<String> seenCustIds = new HashSet<>(chunk.size());
        Set<String> seenNatIds = new HashSet<>(chunk.size());
        Set<String> seenEmails = new HashSet<>(chunk.size());

        long failedCount = 0;
        long duplicateCount = 0;

        for (int i = 0; i < chunk.size(); i++) {
            CsvCustomerRowParser.ParsedRowResult parsed = chunk.get(i);
            if (!parsed.valid()) {
                failedCount++;
                errors.add(new ErrorEntry(
                        parsed.rowNumber(),
                        "VALIDATION",
                        parsed.externalCustomerId(),
                        parsed.errorMessage(),
                        parsed.rawRecord()
                ));
                continue;
            }
            CsvCustomerRowParser.ValidCustomerRow row = parsed.row();
            List<String> dupFields = new ArrayList<>(3);
            if (!seenCustIds.add(row.customerId())) dupFields.add("Customer ID");
            if (!seenNatIds.add(row.nationalId())) dupFields.add("National ID");
            if (!seenEmails.add(row.email())) dupFields.add("Email");

            if (!dupFields.isEmpty()) {
                duplicateCount++;
                errors.add(new ErrorEntry(
                        row.rowNumber(),
                        "DUPLICATE",
                        row.customerId(),
                        "Duplicate " + String.join(", ", dupFields) + " (already in file)",
                        row.rawRecord()
                ));
            } else {
                intraClean.add(row);
            }
        }

        List<CsvCustomerRowParser.ValidCustomerRow> survivors = new ArrayList<>(intraClean.size());
        if (!intraClean.isEmpty()) {
            ExistingMatches existing = findExistingMatches(seenCustIds, seenNatIds, seenEmails);
            for (CsvCustomerRowParser.ValidCustomerRow row : intraClean) {
                List<String> conflicts = new ArrayList<>(3);
                boolean inSameFile = false;

                UUID matchJobCust = existing.byCustomerId().get(row.customerId());
                if (matchJobCust != null || existing.byCustomerId().containsKey(row.customerId())) {
                    conflicts.add("Customer ID");
                    if (jobId.equals(matchJobCust)) inSameFile = true;
                }
                UUID matchJobNat = existing.byNationalId().get(row.nationalId());
                if (matchJobNat != null || existing.byNationalId().containsKey(row.nationalId())) {
                    conflicts.add("National ID");
                    if (jobId.equals(matchJobNat)) inSameFile = true;
                }
                UUID matchJobEmail = existing.byEmail().get(row.email());
                if (matchJobEmail != null || existing.byEmail().containsKey(row.email())) {
                    conflicts.add("Email");
                    if (jobId.equals(matchJobEmail)) inSameFile = true;
                }

                if (!conflicts.isEmpty()) {
                    duplicateCount++;
                    String origin = inSameFile ? "already in file" : "already registered in central database";
                    errors.add(new ErrorEntry(
                            row.rowNumber(),
                            "DUPLICATE",
                            row.customerId(),
                            "Duplicate " + String.join(", ", conflicts) + " (" + origin + ")",
                            row.rawRecord()
                    ));
                } else {
                    survivors.add(row);
                }
            }
        }

        long succeededCount = 0;
        if (!survivors.isEmpty()) {
            batchInsertCustomers(jobId, survivors);
            Set<String> insertedCustIds = findInsertedCustomerIds(jobId, survivors);
            for (CsvCustomerRowParser.ValidCustomerRow row : survivors) {
                if (insertedCustIds.contains(row.customerId())) {
                    succeededCount++;
                } else {
                    duplicateCount++;
                    errors.add(new ErrorEntry(
                            row.rowNumber(),
                            "DUPLICATE",
                            row.customerId(),
                            "Duplicate Customer ID, National ID, or Email (concurrent import conflict)",
                            row.rawRecord()
                    ));
                }
            }
        }

        if (!errors.isEmpty()) {
            batchInsertErrors(jobId, errors);
        }

        return new ChunkOutcome(chunk.size(), succeededCount, failedCount, duplicateCount);
    }

    private ExistingMatches findExistingMatches(Set<String> custIds, Set<String> natIds, Set<String> emails) {
        String[] custArr = custIds.toArray(String[]::new);
        String[] natArr = natIds.toArray(String[]::new);
        String[] emailArr = emails.toArray(String[]::new);

        return jdbc.execute((ConnectionCallback<ExistingMatches>) conn -> {
            Map<String, UUID> byCust = new HashMap<>();
            Map<String, UUID> byNat = new HashMap<>();
            Map<String, UUID> byEmail = new HashMap<>();

            Array aCust = conn.createArrayOf("text", custArr);
            Array aNat = conn.createArrayOf("text", natArr);
            Array aEmail = conn.createArrayOf("text", emailArr);
            try (PreparedStatement ps = conn.prepareStatement(
                    """
                    SELECT external_customer_id, national_id, LOWER(email) AS lower_email, import_job_id
                    FROM customers
                    WHERE external_customer_id = ANY(?) OR national_id = ANY(?) OR LOWER(email) = ANY(?)
                    """
            )) {
                ps.setArray(1, aCust);
                ps.setArray(2, aNat);
                ps.setArray(3, aEmail);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        String cid = rs.getString("external_customer_id");
                        String nid = rs.getString("national_id");
                        String em = rs.getString("lower_email");
                        Object jidObj = rs.getObject("import_job_id");
                        UUID jid = jidObj != null ? UUID.fromString(jidObj.toString()) : null;
                        if (cid != null) byCust.putIfAbsent(cid, jid);
                        if (nid != null) byNat.putIfAbsent(nid, jid);
                        if (em != null) byEmail.putIfAbsent(em, jid);
                    }
                }
            } finally {
                aCust.free();
                aNat.free();
                aEmail.free();
            }
            return new ExistingMatches(byCust, byNat, byEmail);
        });
    }

    private void batchInsertCustomers(UUID jobId, List<CsvCustomerRowParser.ValidCustomerRow> rows) {
        jdbc.batchUpdate(
                """
                INSERT INTO customers (
                    id, external_customer_id, first_name, last_name, full_name,
                    national_id, email, phone, birth_date, source_created_at,
                    password_hash, role, tier, onboarding_source, import_job_id
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{NOOP}UNCLAIMED_BULK_IMPORT', 'CUSTOMER', 'Standard Member', 'BULK_CSV', ?)
                ON CONFLICT DO NOTHING
                """,
                rows,
                rows.size(),
                (ps, r) -> {
                    ps.setObject(1, UUID.randomUUID());
                    ps.setString(2, r.customerId());
                    ps.setString(3, r.firstName());
                    ps.setString(4, r.lastName());
                    ps.setString(5, r.firstName() + " " + r.lastName());
                    ps.setString(6, r.nationalId());
                    ps.setString(7, r.email());
                    ps.setString(8, r.phone());
                    ps.setDate(9, Date.valueOf(r.birthDate()));
                    ps.setTimestamp(10, Timestamp.from(r.createdAt()));
                    ps.setObject(11, jobId);
                }
        );
    }

    private Set<String> findInsertedCustomerIds(UUID jobId, List<CsvCustomerRowParser.ValidCustomerRow> rows) {
        String[] custArr = rows.stream().map(CsvCustomerRowParser.ValidCustomerRow::customerId).toArray(String[]::new);
        return jdbc.execute((ConnectionCallback<Set<String>>) conn -> {
            Set<String> inserted = new HashSet<>(rows.size());
            Array aCust = conn.createArrayOf("text", custArr);
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT external_customer_id FROM customers WHERE import_job_id = ? AND external_customer_id = ANY(?)"
            )) {
                ps.setObject(1, jobId);
                ps.setArray(2, aCust);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        inserted.add(rs.getString(1));
                    }
                }
            } finally {
                aCust.free();
            }
            return inserted;
        });
    }

    private void batchInsertErrors(UUID jobId, List<ErrorEntry> errors) {
        jdbc.batchUpdate(
                """
                INSERT INTO import_job_errors (job_id, row_number, error_type, external_customer_id, error_message, raw_record)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                errors,
                errors.size(),
                (ps, e) -> {
                    ps.setObject(1, jobId);
                    ps.setLong(2, e.rowNumber());
                    ps.setString(3, e.errorType());
                    ps.setString(4, e.externalCustomerId());
                    String msg = e.errorMessage().length() > 500 ? e.errorMessage().substring(0, 500) : e.errorMessage();
                    ps.setString(5, msg);
                    ps.setString(6, e.rawRecord());
                }
        );
    }

    private void updateProgress(UUID jobId, long processed, long succeeded, long failed, long duplicates) {
        jdbc.update(
                "UPDATE import_jobs SET processed_rows = ?, succeeded_rows = ?, failed_rows = ?, duplicate_rows = ? WHERE id = ?",
                processed, succeeded, failed, duplicates, jobId
        );
    }

    private void markFailed(UUID jobId, String reason) {
        jdbc.update(
                "UPDATE import_jobs SET status = 'FAILED', failure_summary = ?, completed_at = COALESCE(completed_at, NOW()) WHERE id = ?",
                reason, jobId
        );
    }

    private long countDataRows(Path file) throws IOException {
        long count = 0;
        try (BufferedReader reader = new BufferedReader(Files.newBufferedReader(file, StandardCharsets.UTF_8), BUFFER_SIZE)) {
            if (reader.readLine() == null) {
                return 0;
            }
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.isBlank()) {
                    count++;
                }
            }
        }
        return count;
    }
}
