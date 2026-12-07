package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.ingestion.CsvCustomerRowParser;
import io.github.abdullahberkeozder.finflow.ingestion.CsvCustomerRowParser.ParsedRowResult;
import io.github.abdullahberkeozder.finflow.ingestion.CsvCustomerRowParser.ValidCustomerRow;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Instant;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class CsvCustomerRowParserTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "Customer ID,First Name,Last Name,National ID,Email,Phone,Birth Date,Created Date",
            "\uFEFFCustomer ID,First Name,Last Name,National ID,Email,Phone,Birth Date,Created Date",
            "customer id, first   name ,LAST NAME,national id,EMAIL,phone,birth date,created date",
            "\"Customer ID\",\"First Name\",\"Last Name\",\"National ID\",\"Email\",\"Phone\",\"Birth Date\",\"Created Date\""
    })
    void acceptsValidHeadersWithOrWithoutBomAndCaseInsensitively(String header) {
        assertThat(CsvCustomerRowParser.validateHeader(header)).isTrue();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {
            "   ",
            "Customer ID,First Name,Last Name,National ID,Email,Phone,Birth Date",
            "Customer ID,First Name,Last Name,National ID,Email,Phone,Birth Date,Created Date,Extra",
            "Customer ID,First Name,Last Name,TCKN,Email,Phone,Birth Date,Created Date",
            "First Name,Customer ID,Last Name,National ID,Email,Phone,Birth Date,Created Date"
    })
    void rejectsInvalidHeaders(String header) {
        assertThat(CsvCustomerRowParser.validateHeader(header)).isFalse();
    }

    @Test
    void stripsUtf8BomOnlyWhenPresent() {
        assertThat(CsvCustomerRowParser.stripBom("\uFEFFCustomer ID")).isEqualTo("Customer ID");
        assertThat(CsvCustomerRowParser.stripBom("Customer ID")).isEqualTo("Customer ID");
        assertThat(CsvCustomerRowParser.stripBom(null)).isNull();
    }

    @Test
    void parsesValidRowWithIsoTimestampIsoBirthDatePhoneNormalizationAndLowercasedEmail() {
        String line = "CUST-1001,Deniz,Yilmaz,10000000146,Deniz.Yilmaz+DEV@FinFlow.ORG,+90 (532) 123-4567,1992-05-15,2026-01-20T14:35:10Z";
        ParsedRowResult result = CsvCustomerRowParser.parse(1L, line);

        assertThat(result.valid()).isTrue();
        assertThat(result.errorMessage()).isNull();
        assertThat(result.rowNumber()).isEqualTo(1L);
        assertThat(result.externalCustomerId()).isEqualTo("CUST-1001");

        ValidCustomerRow row = result.row();
        assertThat(row).isNotNull();
        assertThat(row.customerId()).isEqualTo("CUST-1001");
        assertThat(row.firstName()).isEqualTo("Deniz");
        assertThat(row.lastName()).isEqualTo("Yilmaz");
        assertThat(row.nationalId()).isEqualTo("10000000146");
        assertThat(row.email()).isEqualTo("deniz.yilmaz+dev@finflow.org");
        assertThat(row.phone()).isEqualTo("+905321234567");
        assertThat(row.birthDate()).isEqualTo(LocalDate.of(1992, 5, 15));
        assertThat(row.createdAt()).isEqualTo(Instant.parse("2026-01-20T14:35:10Z"));
        assertThat(row.rawRecord()).isEqualTo(line);
    }

    @Test
    void parsesValidRowWithDotBirthDateDateOnlyCreatedDateQuotedCommasAndDomesticPhone() {
        String line = "\"CUST,1002\",\"Ali, Can\",\"O\"\"Connor\",17291716060,ALEX@EXAMPLE.COM,0 (533) 987 65 43,15.05.1992,2026-02-01";
        ParsedRowResult result = CsvCustomerRowParser.parse(2L, line);

        assertThat(result.valid()).isTrue();
        ValidCustomerRow row = result.row();
        assertThat(row).isNotNull();
        assertThat(row.customerId()).isEqualTo("CUST,1002");
        assertThat(row.firstName()).isEqualTo("Ali, Can");
        assertThat(row.lastName()).isEqualTo("O\"Connor");
        assertThat(row.nationalId()).isEqualTo("17291716060");
        assertThat(row.email()).isEqualTo("alex@example.com");
        assertThat(row.phone()).isEqualTo("05339876543");
        assertThat(row.birthDate()).isEqualTo(LocalDate.of(1992, 5, 15));
        assertThat(row.createdAt()).isEqualTo(Instant.parse("2026-02-01T00:00:00Z"));
    }

    @Test
    void rejectsWrongColumnCount() {
        ParsedRowResult tooFew = CsvCustomerRowParser.parse(3L, "CUST-1,Ali,Veli,10000000146");
        assertThat(tooFew.valid()).isFalse();
        assertThat(tooFew.row()).isNull();
        assertThat(tooFew.externalCustomerId()).isEqualTo("CUST-1");
        assertThat(tooFew.errorMessage()).isEqualTo("Expected 8 columns, found 4");

        ParsedRowResult tooMany = CsvCustomerRowParser.parse(4L, "CUST-2,Ali,Veli,10000000146,a@b.com,05321112233,1990-01-01,2025-01-01,EXTRA");
        assertThat(tooMany.valid()).isFalse();
        assertThat(tooMany.errorMessage()).isEqualTo("Expected 8 columns, found 9");
    }

    @Test
    void rejectsMissingMandatoryFields() {
        ParsedRowResult result = CsvCustomerRowParser.parse(5L, ",,,,,,,");

        assertThat(result.valid()).isFalse();
        assertThat(result.externalCustomerId()).isNull();
        assertThat(result.errorMessage())
                .contains("Customer ID is required")
                .contains("First Name is required")
                .contains("Last Name is required")
                .contains("National ID is required")
                .contains("Email is required")
                .contains("Phone is required")
                .contains("Birth Date is required")
                .contains("Created Date is required");
    }

    @Test
    void rejectsBadNationalId() {
        String line = "CUST-10,Deniz,Kaya,10000000145,deniz@example.com,+905321112233,1990-01-01,2025-01-01";
        ParsedRowResult result = CsvCustomerRowParser.parse(6L, line);

        assertThat(result.valid()).isFalse();
        assertThat(result.errorMessage()).isEqualTo("Invalid National ID (must be valid 11-digit T.C. Kimlik No)");
    }

    @ParameterizedTest
    @ValueSource(strings = {"not-an-email", "user@domain", "user@@domain.com", "@domain.com"})
    void rejectsMalformedEmail(String badEmail) {
        String line = "CUST-11,Deniz,Kaya,10000000146," + badEmail + ",+905321112233,1990-01-01,2025-01-01";
        ParsedRowResult result = CsvCustomerRowParser.parse(7L, line);

        assertThat(result.valid()).isFalse();
        assertThat(result.errorMessage()).isEqualTo("Invalid Email format");
    }

    @ParameterizedTest
    @ValueSource(strings = {"12345", "1234567890123456", "+90abc1234567", "532*111*2233"})
    void rejectsBadPhone(String badPhone) {
        String line = "CUST-12,Deniz,Kaya,10000000146,deniz@example.com," + badPhone + ",1990-01-01,2025-01-01";
        ParsedRowResult result = CsvCustomerRowParser.parse(8L, line);

        assertThat(result.valid()).isFalse();
        assertThat(result.errorMessage()).isEqualTo("Invalid Phone format (expected 10-15 digits)");
    }

    @Test
    void rejectsFutureAndOutOfRangeBirthDates() {
        String futureBirth = LocalDate.now().plusDays(1).toString();
        String futureCreated = LocalDate.now().plusDays(2).toString();
        ParsedRowResult futureResult = CsvCustomerRowParser.parse(
                9L, "CUST-13,Deniz,Kaya,10000000146,deniz@example.com,+905321112233," + futureBirth + "," + futureCreated);
        assertThat(futureResult.valid()).isFalse();
        assertThat(futureResult.errorMessage()).isEqualTo("Birth Date must be between 1900-01-01 and today");

        ParsedRowResult tooOldResult = CsvCustomerRowParser.parse(
                10L, "CUST-14,Deniz,Kaya,10000000146,deniz@example.com,+905321112233,1899-12-31,2026-01-01");
        assertThat(tooOldResult.valid()).isFalse();
        assertThat(tooOldResult.errorMessage()).isEqualTo("Birth Date must be between 1900-01-01 and today");
    }

    @Test
    void rejectsCreatedDateBeforeBirthDate() {
        String line = "CUST-15,Deniz,Kaya,10000000146,deniz@example.com,+905321112233,2000-05-10,2000-05-09T23:59:59Z";
        ParsedRowResult result = CsvCustomerRowParser.parse(11L, line);

        assertThat(result.valid()).isFalse();
        assertThat(result.errorMessage()).isEqualTo("Created Date cannot precede Birth Date");
    }

    @Test
    void aggregatesAllViolationsOnSameRowSeparatedBySemicolon() {
        String futureBirth = LocalDate.now().plusYears(1).toString();
        String line = "X,A,,10000000145,bad-email,123," + futureBirth + ",not-a-date";
        ParsedRowResult result = CsvCustomerRowParser.parse(12L, line);

        assertThat(result.valid()).isFalse();
        assertThat(result.row()).isNull();
        assertThat(result.externalCustomerId()).isEqualTo("X");
        assertThat(result.errorMessage()).contains("; ");
        assertThat(result.errorMessage().split("; "))
                .containsExactly(
                        "Customer ID must be 2-64 characters",
                        "First Name must be 2-60 characters",
                        "Last Name is required",
                        "Invalid National ID (must be valid 11-digit T.C. Kimlik No)",
                        "Invalid Email format",
                        "Invalid Phone format (expected 10-15 digits)",
                        "Birth Date must be between 1900-01-01 and today",
                        "Invalid Created Date format (expected ISO-8601 or YYYY-MM-DD)"
                );
    }
}
