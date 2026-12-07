package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.ingestion.NationalIdValidator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class NationalIdValidatorTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "10000000146",
            "17291716060",
            "11111111110",
            "12345678950",
            "24680135784",
            "19090909018" // exercises negative (7 * oddSum - evenSum) before modulo
    })
    void acceptsMathematicallyValidNationalIds(String tckn) {
        assertThat(NationalIdValidator.isValid(tckn)).isTrue();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "\t\n"})
    void rejectsNullEmptyAndBlankInputs(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"1", "1000000014", "100000001460", "1000000014600"})
    void rejectsLengthsOtherThanEleven(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "1000000014a",
            "10000-00146",
            " 0000000146",
            "1000000014/",
            "1000000014:",
            "abcdefghijk"
    })
    void rejectsNonNumericCharacters(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "00000000000",
            "01111111142" // passes 10th & 11th checksum formulas if leading 0 were permitted
    })
    void rejectsLeadingZero(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "10000000156",
            "17291716050",
            "19090909098"
    })
    void rejectsInvalidTenthDigitChecksum(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "10000000145",
            "10000000147",
            "17291716061",
            "19090909019"
    })
    void rejectsInvalidEleventhDigitChecksum(String raw) {
        assertThat(NationalIdValidator.isValid(raw)).isFalse();
    }

    @Test
    void validatesDeterministicChecksumsAcrossValidCandidate() {
        assertThat(NationalIdValidator.isValid("10000000146")).isTrue();
        assertThat(NationalIdValidator.isValid("10000000140")).isFalse();
    }
}
