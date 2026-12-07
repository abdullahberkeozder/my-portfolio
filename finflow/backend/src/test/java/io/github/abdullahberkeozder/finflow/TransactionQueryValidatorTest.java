package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.transaction.TransactionQueryValidator;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.*;

class TransactionQueryValidatorTest {

    @Test
    void acceptsValidFilterAndCursorParameters() {
        assertThatCode(() -> TransactionQueryValidator.validate(
                List.of("DEPOSIT", "TRANSFER"),
                List.of("SUCCEEDED", "FAILED"),
                new BigDecimal("10.00"),
                new BigDecimal("500.00"),
                Instant.parse("2026-01-01T00:00:00Z"),
                Instant.parse("2026-02-01T00:00:00Z"),
                "date",
                "desc",
                "abc123"
        )).doesNotThrowAnyException();
    }

    @Test
    void rejectsUnsupportedTypeOrStatus() {
        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                List.of("CRYPTO_SWAP"), null, null, null, null, null, "date", "desc", null
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_TYPE_FILTER");

        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, List.of("CANCELLED"), null, null, null, null, "date", "desc", null
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_STATUS_FILTER");
    }

    @Test
    void rejectsInvalidAmountRange() {
        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, null, new BigDecimal("200.00"), new BigDecimal("100.00"), null, null, "date", "desc", null
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_AMOUNT_RANGE");

        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, null, new BigDecimal("-1.00"), null, null, null, "date", "desc", null
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_AMOUNT_RANGE");
    }

    @Test
    void rejectsInvalidDateRange() {
        Instant now = Instant.parse("2026-05-01T00:00:00Z");
        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, null, null, null, now, now, "date", "desc", null
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_DATE_RANGE");
    }

    @Test
    void rejectsCursorWithAmountOrAscendingSort() {
        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, null, null, null, null, null, "amount", "desc", "some-cursor"
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_CURSOR_SORT");

        assertThatThrownBy(() -> TransactionQueryValidator.validate(
                null, null, null, null, null, null, "date", "asc", "some-cursor"
        )).isInstanceOf(ApiException.class).extracting("code").isEqualTo("INVALID_CURSOR_SORT");
    }
}
