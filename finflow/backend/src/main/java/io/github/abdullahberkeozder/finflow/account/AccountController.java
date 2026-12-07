package io.github.abdullahberkeozder.finflow.account;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/accounts")
public class AccountController {
    private final AccountService accountService;

    public AccountController(AccountService accountService) {
        this.accountService = accountService;
    }

    public record CreateAccountRequest(
            @NotBlank @Size(min = 2, max = 80) String name,
            @NotBlank @Pattern(regexp = "USD|TRY") String currency
    ) {}

    public record UpdateAccountStatusRequest(
            @NotBlank @Pattern(regexp = "ACTIVE|FROZEN|CLOSED") String status
    ) {}

    @GetMapping
    public List<AccountService.AccountDto> list(@AuthenticationPrincipal CustomerPrincipal principal) {
        return accountService.listForCustomer(principal.id());
    }

    @GetMapping("/{accountId}")
    public AccountService.AccountDto get(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId
    ) {
        return accountService.getAuthorized(principal, accountId);
    }

    @PostMapping
    public ResponseEntity<AccountService.AccountDto> create(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody CreateAccountRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(accountService.create(principal.id(), request.name(), request.currency()));
    }

    @PatchMapping("/{accountId}/status")
    public AccountService.AccountDto updateStatus(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @Valid @RequestBody UpdateAccountStatusRequest request
    ) {
        return accountService.updateStatus(principal, accountId, request.status());
    }
}
