package io.github.abdullahberkeozder.finflow.card;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/cards")
public class CardController {
    private final CardService cardService;

    public CardController(CardService cardService) {
        this.cardService = cardService;
    }

    public record RequestCardBody(
            @NotNull UUID accountId,
            @NotBlank String cardType,
            @Size(max = 80) String label,
            @Size(max = 24) String theme,
            @Size(max = 120) String holderName,
            @Size(max = 240) String deliveryAddress
    ) {}

    public record UpdateControlsBody(
            Boolean frozen,
            Boolean internationalEnabled,
            Boolean contactlessEnabled,
            BigDecimal dailyAtmLimit,
            BigDecimal dailyPurchaseLimit,
            @Size(max = 240) String billingAddress
    ) {}

    public record ChangePinBody(
            @NotBlank String accountPassword,
            @NotBlank @Pattern(regexp = "\\d{4}") String newPin
    ) {}

    @GetMapping
    public List<CardService.CardDto> list(@AuthenticationPrincipal CustomerPrincipal principal) {
        return cardService.list(principal.id());
    }

    @PostMapping
    public ResponseEntity<CardService.CardDto> requestCard(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody RequestCardBody req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                cardService.requestNewCard(principal, req.accountId(), req.cardType(),
                        req.label(), req.theme(), req.holderName(), req.deliveryAddress())
        );
    }

    @PatchMapping("/{cardId}")
    public CardService.CardDto updateControls(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID cardId,
            @Valid @RequestBody UpdateControlsBody req
    ) {
        return cardService.updateControls(principal.id(), cardId, req.frozen(), req.internationalEnabled(),
                req.contactlessEnabled(), req.dailyAtmLimit(), req.dailyPurchaseLimit(), req.billingAddress());
    }

    @PostMapping("/{cardId}/pin")
    public Map<String, String> changePin(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID cardId,
            @Valid @RequestBody ChangePinBody req
    ) {
        cardService.changePin(principal.id(), cardId, req.accountPassword(), req.newPin());
        return Map.of("status", "UPDATED", "message", "PIN updated successfully.");
    }

    @PostMapping("/{cardId}/report-lost")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reportLost(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID cardId
    ) {
        cardService.reportLostOrStolen(principal.id(), cardId);
    }
}
