package io.github.abdullahberkeozder.finflow.recipient;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/recipients")
public class RecipientController {
    private final RecipientService recipientService;

    public RecipientController(RecipientService recipientService) {
        this.recipientService = recipientService;
    }

    public record CreateRecipientRequest(
            @NotBlank @Size(min = 2, max = 120) String fullName,
            @NotBlank @Size(min = 6, max = 32) String accountNumber,
            @Size(max = 80) String bankName,
            @Size(max = 60) String nickname
    ) {}

    @GetMapping
    public List<RecipientService.RecipientDto> list(@AuthenticationPrincipal CustomerPrincipal principal) {
        return recipientService.list(principal.id());
    }

    @PostMapping
    public ResponseEntity<RecipientService.RecipientDto> create(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody CreateRecipientRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                recipientService.add(
                        principal.id(),
                        request.fullName(),
                        request.accountNumber(),
                        request.bankName(),
                        request.nickname()
                )
        );
    }

    @DeleteMapping("/{recipientId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID recipientId
    ) {
        recipientService.delete(principal.id(), recipientId);
    }
}
