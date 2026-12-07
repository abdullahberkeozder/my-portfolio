package io.github.abdullahberkeozder.finflow.transaction;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

@Service
public class FailedTransactionRecorder {
    private final JdbcTemplate jdbc;

    public FailedTransactionRecorder(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(
            String type,
            String currency,
            long amountMinor,
            UUID sourceAccountId,
            UUID targetAccountId,
            String category,
            String counterpartyName,
            String description,
            String failureReason
    ) {
        Long seq = jdbc.queryForObject("SELECT nextval('tx_reference_seq')", Long.class);
        String refCode = "TRX-" + (seq != null ? seq : System.currentTimeMillis());
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO transactions (id, reference_code, type, status, currency, amount_minor,
                    source_account_id, target_account_id, category, counterparty_name, description, failure_reason, created_at, completed_at)
                VALUES (?, ?, ?, 'FAILED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID(), refCode, type, currency, amountMinor,
                sourceAccountId, targetAccountId, category, counterpartyName, description, failureReason,
                Timestamp.from(now), Timestamp.from(now)
        );
    }
}
