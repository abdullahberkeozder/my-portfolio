package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.MoneyUtils;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.*;

class MoneyUtilsTest {

    @Test
    void convertsMajorAndMinorAccurately() {
        assertThat(MoneyUtils.toMinor(new BigDecimal("30.25"))).isEqualTo(3025L);
        assertThat(MoneyUtils.toMajor(3025L)).isEqualByComparingTo("30.25");
    }

    @Test
    void rejectsZeroOrNegativeAmount() {
        assertThatThrownBy(() -> MoneyUtils.toMinor(BigDecimal.ZERO)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> MoneyUtils.toMinor(new BigDecimal("-5.00"))).isInstanceOf(ApiException.class);
    }

    @Test
    void producesDeterministicSha256() {
        String h1 = MoneyUtils.sha256("TRANSFER|a|b|100");
        String h2 = MoneyUtils.sha256("TRANSFER|a|b|100");
        assertThat(h1).hasSize(64).isEqualTo(h2);
    }
}
