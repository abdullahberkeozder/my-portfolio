package io.github.abdullahberkeozder.finflow.savings;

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
@RequestMapping("/api/v1/savings")
public class SavingsController {
    private final SavingsService savingsService;

    public SavingsController(SavingsService savingsService) {
        this.savingsService = savingsService;
    }

    public record CreateGoalRequest(
            UUID linkedAccountId,
            @NotBlank @Size(min = 2, max = 100) String name,
            @Size(max = 32) String icon,
            @NotBlank String currency,
            @NotNull @DecimalMin("1.00") BigDecimal targetAmount,
            LocalDate targetDate,
            boolean roundUpsEnabled,
            boolean monthlyRecurringEnabled,
            BigDecimal monthlyRecurringAmount,
            boolean smartStashEnabled
    ) {}

    public record UpdateGoalRequest(
            @Size(min = 2, max = 100) String name,
            @Size(max = 32) String icon,
            @DecimalMin("1.00") BigDecimal targetAmount,
            LocalDate targetDate,
            Boolean roundUpsEnabled,
            Boolean monthlyRecurringEnabled,
            BigDecimal monthlyRecurringAmount,
            Boolean smartStashEnabled
    ) {}

    public record ContributeRequest(
            @NotNull UUID sourceAccountId,
            @NotNull @DecimalMin("0.01") BigDecimal amount
    ) {}

    @GetMapping
    public SavingsService.SavingsOverviewDto overview(@AuthenticationPrincipal CustomerPrincipal principal) {
        return savingsService.overview(principal.id());
    }

    @GetMapping("/{goalId}")
    public SavingsService.SavingsGoalDetailDto detail(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID goalId
    ) {
        return savingsService.detail(principal.id(), goalId);
    }

    @PostMapping
    public ResponseEntity<SavingsService.SavingsGoalDto> create(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody CreateGoalRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                savingsService.create(
                        principal, req.linkedAccountId(), req.name(), req.icon(), req.currency(),
                        req.targetAmount(), req.targetDate(), req.roundUpsEnabled(),
                        req.monthlyRecurringEnabled(), req.monthlyRecurringAmount(), req.smartStashEnabled()
                )
        );
    }

    @PatchMapping("/{goalId}")
    public SavingsService.SavingsGoalDto update(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID goalId,
            @Valid @RequestBody UpdateGoalRequest req
    ) {
        return savingsService.update(
                principal.id(), goalId, req.name(), req.icon(), req.targetAmount(), req.targetDate(),
                req.roundUpsEnabled(), req.monthlyRecurringEnabled(), req.monthlyRecurringAmount(), req.smartStashEnabled()
        );
    }

    @PostMapping("/{goalId}/contributions")
    public SavingsService.SavingsGoalDto contribute(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID goalId,
            @Valid @RequestBody ContributeRequest req
    ) {
        return savingsService.contribute(principal, goalId, req.sourceAccountId(), req.amount());
    }

    @DeleteMapping("/{goalId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID goalId
    ) {
        savingsService.delete(principal.id(), goalId);
    }
}
