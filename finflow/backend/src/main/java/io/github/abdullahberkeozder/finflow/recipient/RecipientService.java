package io.github.abdullahberkeozder.finflow.recipient;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class RecipientService {
    private final JdbcTemplate jdbc;

    public RecipientService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record RecipientDto(
            UUID id,
            String fullName,
            String accountNumber,
            String bankName,
            String nickname,
            Instant createdAt
    ) {}

    public List<RecipientDto> list(UUID customerId) {
        return jdbc.query(
                """
                SELECT id, full_name, account_number, bank_name, nickname, created_at
                FROM saved_recipients
                WHERE customer_id = ?
                ORDER BY created_at DESC
                """,
                (rs, rowNum) -> new RecipientDto(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("full_name"),
                        rs.getString("account_number"),
                        rs.getString("bank_name"),
                        rs.getString("nickname"),
                        rs.getTimestamp("created_at").toInstant()
                ),
                customerId
        );
    }

    public RecipientDto add(UUID customerId, String fullName, String accountNumber, String bankName, String nickname) {
        UUID id = UUID.randomUUID();
        String cleanBank = (bankName == null || bankName.isBlank()) ? "FinFlow Bank" : bankName.trim();
        String cleanNick = (nickname == null || nickname.isBlank()) ? null : nickname.trim();
        try {
            jdbc.update(
                    "INSERT INTO saved_recipients (id, customer_id, full_name, account_number, bank_name, nickname) VALUES (?, ?, ?, ?, ?, ?)",
                    id, customerId, fullName.trim(), accountNumber.trim().toUpperCase(), cleanBank, cleanNick
            );
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "RECIPIENT_EXISTS", "This account number is already saved in your recipients.");
        }
        return new RecipientDto(id, fullName.trim(), accountNumber.trim().toUpperCase(), cleanBank, cleanNick, Instant.now());
    }

    public void delete(UUID customerId, UUID recipientId) {
        int removed = jdbc.update(
                "DELETE FROM saved_recipients WHERE id = ? AND customer_id = ?",
                recipientId, customerId
        );
        if (removed == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "RECIPIENT_NOT_FOUND", "Saved recipient not found.");
        }
    }
}
