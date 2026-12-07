package io.github.abdullahberkeozder.finflow.ingestion;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.net.URI;
import java.nio.file.Path;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/imports")
public class BulkImportController {
    private final BulkImportService service;

    public BulkImportController(BulkImportService service) {
        this.service = service;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<BulkImportService.ImportJobDto> upload(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @RequestParam("file") MultipartFile file
    ) {
        BulkImportService.ImportJobDto job = service.startUpload(principal, file);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .location(URI.create("/api/v1/imports/" + job.id()))
                .body(job);
    }

    @PostMapping("/sample")
    public ResponseEntity<BulkImportService.ImportJobDto> runSample(
            @AuthenticationPrincipal CustomerPrincipal principal
    ) {
        BulkImportService.ImportJobDto job = service.startSampleImport(principal);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .location(URI.create("/api/v1/imports/" + job.id()))
                .body(job);
    }

    @GetMapping(value = "/sample.csv", produces = "text/csv")
    public ResponseEntity<Resource> downloadSampleCsv() {
        Path sample = service.resolveSampleCsvPath();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"customers-onboarding-10k.csv\"")
                .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                .body(new FileSystemResource(sample));
    }

    @GetMapping
    public BulkImportService.ImportOverviewDto list(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        return service.listJobs(principal, status, page, size);
    }

    @GetMapping("/{jobId}")
    public BulkImportService.ImportJobDto get(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID jobId
    ) {
        return service.getJob(principal, jobId);
    }

    @GetMapping("/{jobId}/errors")
    public BulkImportService.ImportErrorPageDto listErrors(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID jobId,
            @RequestParam(required = false) String errorType,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return service.listErrors(principal, jobId, errorType, search, page, size);
    }

    @GetMapping(value = "/{jobId}/errors/export.csv", produces = "text/csv")
    public ResponseEntity<StreamingResponseBody> exportErrorsCsv(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID jobId,
            @RequestParam(required = false) String errorType
    ) {
        BulkImportService.ImportJobDto job = service.getJob(principal, jobId);
        StreamingResponseBody body = outputStream -> service.streamErrorCsv(principal, jobId, errorType, outputStream);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"import-errors-" + job.jobReference() + ".csv\"")
                .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                .body(body);
    }
}
