package io.github.abdullahberkeozder.finflow.card;

import io.github.abdullahberkeozder.finflow.account.AccountService;
import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class CardService {
    private final JdbcTemplate jdbc;
    private final AccountService accountService;
    private final PasswordEncoder encoder;

    public CardService(JdbcTemplate jdbc, AccountService accountService, PasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.accountService = accountService;
        this.encoder = encoder;
    }

    public record CardDto(
            UUID id,
            UUID accountId,
            String accountName,
            String currency,
            String label,
            String cardType,
            String network,
            String theme,
            String holderName,
            String last4,
            String maskedNumber,
            String expiryDate,
            String cvvCode,
            String billingAddress,
            boolean frozen,
            boolean internationalEnabled,
            boolean contactlessEnabled,
            BigDecimal dailyAtmLimit,
            BigDecimal dailyAtmMax,
            BigDecimal dailyPurchaseLimit,
            BigDecimal dailyPurchaseMax,
            String status,
            Instant createdAt
    ) {}

    public List<CardDto> list(UUID customerId) {
        return jdbc.query(
                """
                SELECT c.*, a.name AS account_name, a.currency
                FROM cards c
                JOIN accounts a ON a.id = c.account_id
                WHERE c.customer_id = ? AND c.status <> 'REPLACED'
                ORDER BY c.created_at ASC
                """,
                (rs, rowNum) -> mapCard(rs),
                customerId
        );
    }

    @Transactional
    public CardDto requestNewCard(CustomerPrincipal principal, UUID accountId, String cardType,
                                  String label, String theme, String holderName, String deliveryAddress) {
        AccountService.AccountDto account = accountService.getAuthorized(principal, accountId);
        String normType = "VIRTUAL".equalsIgnoreCase(cardType) ? "VIRTUAL" : "PHYSICAL";
        String cleanTheme = (theme == null || theme.isBlank()) ? (normType.equals("VIRTUAL") ? "INDIGO" : "OBSIDIAN") : theme.trim().toUpperCase();
        String cleanLabel = (label == null || label.isBlank())
                ? (normType.equals("VIRTUAL") ? "Virtual Card" : "Premium Metal Debit")
                : label.trim();
        String cleanHolder = (holderName == null || holderName.isBlank()) ? principal.fullName() : holderName.trim();

        int p1 = ThreadLocalRandom.current().nextInt(4000, 4999);
        int p4 = ThreadLocalRandom.current().nextInt(1000, 9999);
        String last4 = String.valueOf(p4);
        String masked = p1 + " •••• •••• " + last4;
        YearMonth exp = YearMonth.now().plusYears(4);
        String expiry = String.format("%02d/%02d", exp.getMonthValue(), exp.getYear() % 100);
        String cvv = String.valueOf(ThreadLocalRandom.current().nextInt(100, 999));

        UUID id = UUID.randomUUID();
        jdbc.update(
                """
                INSERT INTO cards (id, customer_id, account_id, label, card_type, network, theme, holder_name,
                    last4, masked_number, expiry_date, cvv_code, pin_hash, billing_address,
                    frozen, international_enabled, contactless_enabled,
                    daily_atm_limit_minor, daily_atm_max_minor, daily_purchase_limit_minor, daily_purchase_max_minor, status)
                VALUES (?, ?, ?, ?, ?, 'VISA', ?, ?, ?, ?, ?, ?, ?, ?, FALSE, TRUE, TRUE, 50000, 200000, 500000, 1000000, 'ACTIVE')
                """,
                id, principal.id(), account.id(), cleanLabel, normType, cleanTheme, cleanHolder.toUpperCase(),
                last4, masked, expiry, cvv, encoder.encode("0000"),
                (deliveryAddress == null || deliveryAddress.isBlank()) ? "1245 Market Street, Suite 400, San Francisco, CA 94103" : deliveryAddress.trim()
        );
        return getOwned(principal.id(), id);
    }

    @Transactional
    public CardDto updateControls(UUID customerId, UUID cardId, Boolean frozen, Boolean internationalEnabled,
                                  Boolean contactlessEnabled, BigDecimal dailyAtmLimit, BigDecimal dailyPurchaseLimit,
                                  String billingAddress) {
        CardDto cur = getOwned(customerId, cardId);
        boolean nextFrozen = frozen != null ? frozen : cur.frozen();
        boolean nextIntl = internationalEnabled != null ? internationalEnabled : cur.internationalEnabled();
        boolean nextContactless = contactlessEnabled != null ? contactlessEnabled : cur.contactlessEnabled();

        long nextAtm = dailyAtmLimit != null
                ? Math.min(MoneyUtils.toMinor(cur.dailyAtmMax()), Math.max(0L, toMinorAllowZero(dailyAtmLimit)))
                : toMinorAllowZero(cur.dailyAtmLimit());
        long nextPurchase = dailyPurchaseLimit != null
                ? Math.min(MoneyUtils.toMinor(cur.dailyPurchaseMax()), Math.max(0L, toMinorAllowZero(dailyPurchaseLimit)))
                : toMinorAllowZero(cur.dailyPurchaseLimit());

        String nextAddr = billingAddress != null ? billingAddress.trim() : cur.billingAddress();
        String nextStatus = nextFrozen ? "FROZEN" : "ACTIVE";

        jdbc.update(
                """
                UPDATE cards
                SET frozen = ?, international_enabled = ?, contactless_enabled = ?,
                    daily_atm_limit_minor = ?, daily_purchase_limit_minor = ?, billing_address = ?, status = ?
                WHERE id = ? AND customer_id = ?
                """,
                nextFrozen, nextIntl, nextContactless, nextAtm, nextPurchase, nextAddr, nextStatus, cardId, customerId
        );
        return getOwned(customerId, cardId);
    }

    @Transactional
    public void changePin(UUID customerId, UUID cardId, String accountPassword, String newPin) {
        getOwned(customerId, cardId);
        String storedPass = jdbc.queryForObject("SELECT password_hash FROM customers WHERE id = ?", String.class, customerId);
        if (storedPass == null || !encoder.matches(accountPassword, storedPass)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_PASSWORD", "Account password verification failed.");
        }
        if (newPin == null || !newPin.matches("\\d{4}")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PIN", "PIN must be exactly 4 digits.");
        }
        jdbc.update("UPDATE cards SET pin_hash = ? WHERE id = ? AND customer_id = ?", encoder.encode(newPin), cardId, customerId);
    }

    @Transactional
    public void reportLostOrStolen(UUID customerId, UUID cardId) {
        getOwned(customerId, cardId);
        jdbc.update("UPDATE cards SET frozen = TRUE, status = 'REPLACED' WHERE id = ? AND customer_id = ?", cardId, customerId);
    }

    private CardDto getOwned(UUID customerId, UUID cardId) {
        List<CardDto> rows = jdbc.query(
                """
                SELECT c.*, a.name AS account_name, a.currency
                FROM cards c
                JOIN accounts a ON a.id = c.account_id
                WHERE c.id = ? AND c.customer_id = ?
                """,
                (rs, rowNum) -> mapCard(rs),
                cardId, customerId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "CARD_NOT_FOUND", "Card not found.");
        }
        return rows.getFirst();
    }

    private CardDto mapCard(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new CardDto(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("account_id")),
                rs.getString("account_name"),
                rs.getString("currency"),
                rs.getString("label"),
                rs.getString("card_type"),
                rs.getString("network"),
                rs.getString("theme"),
                rs.getString("holder_name"),
                rs.getString("last4"),
                rs.getString("masked_number"),
                rs.getString("expiry_date"),
                rs.getString("cvv_code"),
                rs.getString("billing_address"),
                rs.getBoolean("frozen"),
                rs.getBoolean("international_enabled"),
                rs.getBoolean("contactless_enabled"),
                MoneyUtils.toMajor(rs.getLong("daily_atm_limit_minor")),
                MoneyUtils.toMajor(rs.getLong("daily_atm_max_minor")),
                MoneyUtils.toMajor(rs.getLong("daily_purchase_limit_minor")),
                MoneyUtils.toMajor(rs.getLong("daily_purchase_max_minor")),
                rs.getString("status"),
                rs.getTimestamp("created_at").toInstant()
        );
    }

    private static long toMinorAllowZero(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return 0L;
        return MoneyUtils.toMinor(amount);
    }
}
