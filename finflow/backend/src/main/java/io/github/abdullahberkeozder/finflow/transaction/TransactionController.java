package io.github.abdullahberkeozder.finflow.transaction;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class TransactionController {
    private final TransactionService transactionService;

    public TransactionController(TransactionService transactionService) {
        this.transactionService = transactionService;
    }

    public record DepositRequest(
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @Size(max = 32) String category,
            @Size(max = 240) String description
    ) {}

    public record WithdrawalRequest(
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @Size(max = 32) String category,
            @Size(max = 120) String counterparty,
            @Size(max = 240) String description
    ) {}

    public record TransferRequest(
            @NotNull UUID sourceAccountId,
            @NotBlank @Size(min = 6, max = 32) String targetAccountNumber,
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @Size(max = 32) String category,
            @Size(max = 240) String description
    ) {}

    @PostMapping("/accounts/{accountId}/deposits")
    public ResponseEntity<TransactionService.TransactionDto> deposit(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody DepositRequest request
    ) {
        TransactionService.OperationResult result = transactionService.deposit(
                principal, accountId, idempotencyKey, request.amount(), request.category(), request.description()
        );
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.transaction());
    }

    @PostMapping("/accounts/{accountId}/withdrawals")
    public ResponseEntity<TransactionService.TransactionDto> withdraw(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody WithdrawalRequest request
    ) {
        TransactionService.OperationResult result = transactionService.withdraw(
                principal, accountId, idempotencyKey, request.amount(), request.category(), request.counterparty(), request.description()
        );
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.transaction());
    }

    @PostMapping("/transfers")
    public ResponseEntity<TransactionService.TransactionDto> transfer(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody TransferRequest request
    ) {
        TransactionService.OperationResult result = transactionService.transfer(
                principal, request.sourceAccountId(), request.targetAccountNumber(),
                idempotencyKey, request.amount(), request.category(), request.description()
        );
        return ResponseEntity.status(result.replayed() ? HttpStatus.OK : HttpStatus.CREATED).body(result.transaction());
    }

    @GetMapping("/accounts/{accountId}/transactions")
    public TransactionService.TransactionPage list(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) List<String> type,
            @RequestParam(required = false) List<String> category,
            @RequestParam(required = false) List<String> status,
            @RequestParam(required = false) BigDecimal minAmount,
            @RequestParam(required = false) BigDecimal maxAmount,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "date") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String cursor
    ) {
        return transactionService.listForAccount(principal, accountId, search, type, category, status,
                minAmount, maxAmount, from, to, sortBy, sortDir, page, size, cursor);
    }

    @GetMapping(value = "/accounts/{accountId}/transactions/export.csv", produces = "text/csv")
    public ResponseEntity<String> exportCsv(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) List<String> type,
            @RequestParam(required = false) List<String> category,
            @RequestParam(required = false) List<String> status,
            @RequestParam(required = false) BigDecimal minAmount,
            @RequestParam(required = false) BigDecimal maxAmount,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        String csv = transactionService.exportCsv(principal, accountId, search, type, category, status, minAmount, maxAmount, from, to);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"finflow-transactions.csv\"")
                .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                .body(csv);
    }

    @GetMapping("/transactions/{transactionId}")
    public TransactionService.TransactionDto get(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID transactionId
    ) {
        return transactionService.getAuthorizedTransaction(principal, transactionId);
    }
}
