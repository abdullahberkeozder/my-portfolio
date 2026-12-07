package io.github.abdullahberkeozder.finflow.ingestion;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class BulkImportService {
    private final JdbcTemplate jdbc;
    private final BulkImportWorker worker;
    private final long maxFileBytes;

    public BulkImportService(
            JdbcTemplate jdbc,
            BulkImportWorker worker,
            @Value("${finflow.ingestion.max-file-bytes:157286400}") long maxFileBytes
    ) {
        this.jdbc = jdbc;
        this.worker = worker;
        this.maxFileBytes = maxFileBytes;
    }

    public record ImportJobDto(
            UUID id,
            String jobReference,
            String fileName,
            long fileSizeBytes,
            String status,
            long totalRows,
            long processedRows,
            long succeededRows,
            long failedRows,
            long duplicateRows,
            int progressPercent,
            long durationMs,
            long rowsPerSecond,
            String failureSummary,
            Instant createdAt,
            Instant startedAt,
            Instant completedAt
    ) {}

    public record ImportOverviewDto(
            long totalJobs,
            long totalOnboardedCustomers,
            long activeJobs,
            List<ImportJobDto> items,
            int page,
            int size,
            boolean hasNext
    ) {}

    public record ImportErrorDto(
            long id,
            long rowNumber,
            String errorType,
            String externalCustomerId,
            String errorMessage,
            String rawRecord,
            Instant createdAt
    ) {}

    public record ImportErrorPageDto(
            List<ImportErrorDto> items,
            long totalCount,
            int page,
            int size,
            boolean hasNext
    ) {}

    public ImportJobDto startUpload(CustomerPrincipal principal, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FILE", "CSV file is empty or missing.");
        }
        if (file.getSize() > maxFileBytes) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE",
                    "CSV file exceeds maximum size of " + (maxFileBytes / (1024 * 1024)) + " MB.");
        }
        String originalName = file.getOriginalFilename() != null ? Path.of(file.getOriginalFilename()).getFileName().toString() : "upload.csv";
        if (!originalName.toLowerCase().endsWith(".csv")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILE_FORMAT", "Only .csv files are supported.");
        }

        // Validate header synchronously using bounded read of line 1
        try (BufferedReader headerReader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String header = headerReader.readLine();
            if (!CsvCustomerRowParser.validateHeader(header)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CSV_HEADER",
                        "CSV header must match: " + String.join(", ", CsvCustomerRowParser.EXPECTED_HEADERS));
            }
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNREADABLE_FILE", "Could not read uploaded CSV stream.");
        }

        Path tempFile;
        try {
            tempFile = Files.createTempFile("finflow-import-", ".csv");
            file.transferTo(tempFile);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "UPLOAD_STORAGE_ERROR", "Could not stage CSV file for background processing.");
        }

        return enqueueJob(principal.id(), originalName, file.getSize(), tempFile);
    }

    public ImportJobDto startSampleImport(CustomerPrincipal principal) {
        Path samplePath = resolveSampleCsvPath();
        try {
            long size = Files.size(samplePath);
            Path tempFile = Files.createTempFile("finflow-sample-import-", ".csv");
            Files.copy(samplePath, tempFile, StandardCopyOption.REPLACE_EXISTING);
            return enqueueJob(principal.id(), samplePath.getFileName().toString(), size, tempFile);
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "SAMPLE_IO_ERROR", "Could not queue sample CSV file.");
        }
    }

    public Path resolveSampleCsvPath() {
        List<Path> candidates = List.of(
                Path.of("samples", "customers-onboarding-10k.csv"),
                Path.of("..", "samples", "customers-onboarding-10k.csv"),
                Path.of("finflow", "samples", "customers-onboarding-10k.csv")
        );
        for (Path p : candidates) {
            if (Files.isRegularFile(p)) {
                return p.toAbsolutePath().normalize();
            }
        }
        throw new ApiException(HttpStatus.NOT_FOUND, "SAMPLE_NOT_FOUND", "Bundled 10k sample CSV file was not found.");
    }

    private ImportJobDto enqueueJob(UUID uploadedBy, String fileName, long fileSizeBytes, Path tempFile) {
        UUID jobId = UUID.randomUUID();
        Long seq = jdbc.queryForObject("SELECT nextval('import_job_seq')", Long.class);
        String ref = "IMP-" + (seq != null ? seq : System.currentTimeMillis());

        jdbc.update(
                """
                INSERT INTO import_jobs (id, job_reference, uploaded_by, file_name, file_size_bytes, status)
                VALUES (?, ?, ?, ?, ?, 'PENDING')
                """,
                jobId, ref, uploadedBy, fileName, fileSizeBytes
        );

        ImportJobDto created = getJobInternal(jobId);
        worker.processFileAsync(jobId, tempFile);
        return created;
    }

    public ImportOverviewDto listJobs(CustomerPrincipal principal, String status, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(50, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> params = new ArrayList<>();
        if (!principal.isAdmin()) {
            where.append(" AND uploaded_by = ?");
            params.add(principal.id());
        }
        if (status != null && !status.isBlank()) {
            where.append(" AND status = ?");
            params.add(status.trim().toUpperCase());
        }

        Long totalJobs = jdbc.queryForObject("SELECT COUNT(*) FROM import_jobs" + where, Long.class, params.toArray());
        Long activeJobs = jdbc.queryForObject(
                "SELECT COUNT(*) FROM import_jobs" + where + " AND status IN ('PENDING', 'PROCESSING')",
                Long.class, params.toArray()
        );
        Long onboardedCustomers = jdbc.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE onboarding_source = 'BULK_CSV'",
                Long.class
        );

        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize + 1);
        pageParams.add(safePage * safeSize);

        List<ImportJobDto> fetched = jdbc.query(
                "SELECT * FROM import_jobs" + where + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (rs, rowNum) -> mapJob(rs),
                pageParams.toArray()
        );
        boolean hasNext = fetched.size() > safeSize;
        List<ImportJobDto> items = hasNext ? fetched.subList(0, safeSize) : fetched;

        return new ImportOverviewDto(
                totalJobs != null ? totalJobs : 0L,
                onboardedCustomers != null ? onboardedCustomers : 0L,
                activeJobs != null ? activeJobs : 0L,
                items,
                safePage,
                safeSize,
                hasNext
        );
    }

    public ImportJobDto getJob(CustomerPrincipal principal, UUID jobId) {
        ImportJobDto job = getJobInternal(jobId);
        if (!principal.isAdmin()) {
            UUID owner = jdbc.queryForObject("SELECT uploaded_by FROM import_jobs WHERE id = ?", UUID.class, jobId);
            if (!principal.id().equals(owner)) {
                throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have access to this import job.");
            }
        }
        return job;
    }

    public ImportErrorPageDto listErrors(CustomerPrincipal principal, UUID jobId, String errorType, String search, int page, int size) {
        getJob(principal, jobId);
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));

        StringBuilder where = new StringBuilder(" WHERE job_id = ?");
        List<Object> params = new ArrayList<>();
        params.add(jobId);

        if (errorType != null && !errorType.isBlank()) {
            where.append(" AND error_type = ?");
            params.add(errorType.trim().toUpperCase());
        }
        if (search != null && !search.isBlank()) {
            String pat = "%" + search.trim().toLowerCase() + "%";
            where.append(" AND (LOWER(COALESCE(external_customer_id,'')) LIKE ? OR LOWER(error_message) LIKE ?)");
            params.add(pat);
            params.add(pat);
        }

        Long totalCount = jdbc.queryForObject("SELECT COUNT(*) FROM import_job_errors" + where, Long.class, params.toArray());

        List<Object> pageParams = new ArrayList<>(params);
        pageParams.add(safeSize + 1);
        pageParams.add(safePage * safeSize);

        List<ImportErrorDto> fetched = jdbc.query(
                "SELECT id, row_number, error_type, external_customer_id, error_message, raw_record, created_at " +
                        "FROM import_job_errors" + where + " ORDER BY row_number ASC, id ASC LIMIT ? OFFSET ?",
                (rs, rowNum) -> new ImportErrorDto(
                        rs.getLong("id"),
                        rs.getLong("row_number"),
                        rs.getString("error_type"),
                        rs.getString("external_customer_id"),
                        rs.getString("error_message"),
                        rs.getString("raw_record"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                pageParams.toArray()
        );
        boolean hasNext = fetched.size() > safeSize;
        List<ImportErrorDto> items = hasNext ? fetched.subList(0, safeSize) : fetched;

        return new ImportErrorPageDto(items, totalCount != null ? totalCount : 0L, safePage, safeSize, hasNext);
    }

    public void streamErrorCsv(CustomerPrincipal principal, UUID jobId, String errorType, OutputStream out) throws IOException {
        getJob(principal, jobId);
        BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8), 65_536);
        writer.write("RowNumber,ErrorType,CustomerID,ErrorMessage,RawRecord\n");

        long lastId = 0;
        int batchLimit = 5000;
        while (true) {
            StringBuilder sql = new StringBuilder(
                    "SELECT id, row_number, error_type, external_customer_id, error_message, raw_record FROM import_job_errors WHERE job_id = ? AND id > ?"
            );
            List<Object> params = new ArrayList<>();
            params.add(jobId);
            params.add(lastId);
            if (errorType != null && !errorType.isBlank()) {
                sql.append(" AND error_type = ?");
                params.add(errorType.trim().toUpperCase());
            }
            sql.append(" ORDER BY id ASC LIMIT ?");
            params.add(batchLimit);

            List<ImportErrorDto> batch = jdbc.query(
                    sql.toString(),
                    (rs, rowNum) -> new ImportErrorDto(
                            rs.getLong("id"),
                            rs.getLong("row_number"),
                            rs.getString("error_type"),
                            rs.getString("external_customer_id"),
                            rs.getString("error_message"),
                            rs.getString("raw_record"),
                            Instant.now()
                    ),
                    params.toArray()
            );
            if (batch.isEmpty()) {
                break;
            }
            for (ImportErrorDto err : batch) {
                writer.write(String.valueOf(err.rowNumber()));
                writer.write(',');
                writer.write(csv(err.errorType()));
                writer.write(',');
                writer.write(csv(err.externalCustomerId() != null ? err.externalCustomerId() : ""));
                writer.write(',');
                writer.write(csv(err.errorMessage()));
                writer.write(',');
                writer.write(csv(err.rawRecord() != null ? err.rawRecord() : ""));
                writer.write('\n');
                lastId = err.id();
            }
            if (batch.size() < batchLimit) {
                break;
            }
        }
        writer.flush();
    }

    private ImportJobDto getJobInternal(UUID jobId) {
        List<ImportJobDto> rows = jdbc.query("SELECT * FROM import_jobs WHERE id = ?", (rs, rowNum) -> mapJob(rs), jobId);
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "IMPORT_JOB_NOT_FOUND", "Import job not found.");
        }
        return rows.getFirst();
    }

    private ImportJobDto mapJob(java.sql.ResultSet rs) throws java.sql.SQLException {
        long total = rs.getLong("total_rows");
        long processed = rs.getLong("processed_rows");
        Timestamp startedTs = rs.getTimestamp("started_at");
        Timestamp completedTs = rs.getTimestamp("completed_at");
        Instant started = startedTs != null ? startedTs.toInstant() : null;
        Instant completed = completedTs != null ? completedTs.toInstant() : null;

        int pct = 0;
        if ("COMPLETED".equals(rs.getString("status")) || "PARTIALLY_COMPLETED".equals(rs.getString("status"))) {
            pct = 100;
        } else if (total > 0) {
            pct = (int) Math.min(99, Math.round((processed * 100.0) / total));
        }

        long durationMs = 0;
        if (started != null) {
            Instant end = completed != null ? completed : Instant.now();
            durationMs = Math.max(1, Duration.between(started, end).toMillis());
        }
        long rps = (durationMs > 0 && processed > 0) ? Math.round((processed * 1000.0) / durationMs) : 0;

        return new ImportJobDto(
                UUID.fromString(rs.getString("id")),
                rs.getString("job_reference"),
                rs.getString("file_name"),
                rs.getLong("file_size_bytes"),
                rs.getString("status"),
                total,
                processed,
                rs.getLong("succeeded_rows"),
                rs.getLong("failed_rows"),
                rs.getLong("duplicate_rows"),
                pct,
                durationMs,
                rps,
                rs.getString("failure_summary"),
                rs.getTimestamp("created_at").toInstant(),
                started,
                completed
        );
    }

    private static String csv(String v) {
        return "\"" + v.replace("\"", "\"\"") + "\"";
    }
}
