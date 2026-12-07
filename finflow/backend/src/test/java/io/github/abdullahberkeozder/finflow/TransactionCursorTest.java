package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.transaction.TransactionCursor;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;

class TransactionCursorTest {

    @Test
    void encodesAndDecodesRoundtripLosslessly() {
        Instant ts = Instant.ofEpochMilli(1733580000123L);
        UUID id = UUID.fromString("11111111-2222-3333-4444-555555555555");
        TransactionCursor original = new TransactionCursor(ts, id);

        String encoded = original.encode();
        TransactionCursor decoded = TransactionCursor.decode(encoded);

        assertThat(encoded).doesNotContain("=");
        assertThat(decoded.createdAt()).isEqualTo(ts);
        assertThat(decoded.id()).isEqualTo(id);
    }

    @Test
    void rejectsNullOrBlankCursor() {
        assertThatThrownBy(() -> TransactionCursor.decode(null))
                .isInstanceOf(ApiException.class)
                .extracting("status", "code")
                .containsExactly(HttpStatus.BAD_REQUEST, "INVALID_CURSOR");

        assertThatThrownBy(() -> TransactionCursor.decode("   "))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURSOR");
    }

    @Test
    void rejectsCorruptedBase64OrMalformedPayload() {
        assertThatThrownBy(() -> TransactionCursor.decode("!!!not-base64!!!"))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURSOR");

        String missingDelimiter = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("1733580000123".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> TransactionCursor.decode(missingDelimiter))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURSOR");

        String badUuid = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("1733580000123:not-a-uuid".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> TransactionCursor.decode(badUuid))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("INVALID_CURSOR");
    }
}
