package io.github.abdullahberkeozder.finflow.recurring;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/recurring-payments")
public class RecurringPaymentController {
    private final RecurringPaymentService service;

    public RecurringPaymentController(RecurringPaymentService service) {
        this.service = service;
    }

    public record CreateRecurringRequest(
            @NotNull UUID sourceAccountId,
            @NotBlank @Size(min = 2, max = 120) String merchantName,
            @Size(max = 140) String subtitle,
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @NotBlank String frequency,
            @Size(max = 32) String category,
            @NotNull LocalDate startDate,
            LocalDate endDate,
            boolean overdraftProtection
    ) {}

    public record UpdateRecurringRequest(
            UUID sourceAccountId,
            @DecimalMin("0.01") BigDecimal amount,
            String frequency,
            LocalDate nextPaymentDate,
            LocalDate endDate,
            @Size(max = 32) String category
    ) {}

    public record PauseRequest(String duration) {}

    @GetMapping
    public RecurringPaymentService.RecurringOverviewDto list(@AuthenticationPrincipal CustomerPrincipal principal) {
        return service.list(principal.id());
    }

    @PostMapping
    public ResponseEntity<RecurringPaymentService.RecurringPaymentDto> create(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody CreateRecurringRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                service.create(
                        principal, req.sourceAccountId(), req.merchantName(), req.subtitle(),
                        req.amount(), req.frequency(), req.category(), req.startDate(),
                        req.endDate(), req.overdraftProtection()
                )
        );
    }

    @PatchMapping("/{id}")
    public RecurringPaymentService.RecurringPaymentDto update(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateRecurringRequest req
    ) {
        return service.update(principal, id, req.sourceAccountId(), req.amount(), req.frequency(),
                req.nextPaymentDate(), req.endDate(), req.category());
    }

    @PostMapping("/{id}/pause")
    public RecurringPaymentService.RecurringPaymentDto pause(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID id,
            @RequestBody(required = false) PauseRequest req
    ) {
        return service.pause(principal.id(), id, req != null ? req.duration() : "Until I resume");
    }

    @PostMapping("/{id}/resume")
    public RecurringPaymentService.RecurringPaymentDto resume(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID id
    ) {
        return service.resume(principal.id(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID id
    ) {
        service.delete(principal.id(), id);
    }
}
