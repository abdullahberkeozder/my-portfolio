package io.github.abdullahberkeozder.finflow.ingestion;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

public final class CsvCustomerRowParser {
    public static final List<String> EXPECTED_HEADERS = List.of(
            "Customer ID",
            "First Name",
            "Last Name",
            "National ID",
            "Email",
            "Phone",
            "Birth Date",
            "Created Date"
    );

    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}$");
    private static final DateTimeFormatter DOT_DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final LocalDate MIN_BIRTH_DATE = LocalDate.of(1900, 1, 1);

    private CsvCustomerRowParser() {}

    public record ValidCustomerRow(
            long rowNumber,
            String customerId,
            String firstName,
            String lastName,
            String nationalId,
            String email,
            String phone,
            LocalDate birthDate,
            Instant createdAt,
            String rawRecord
    ) {}

    public record ParsedRowResult(
            boolean valid,
            long rowNumber,
            ValidCustomerRow row,
            String externalCustomerId,
            String errorMessage,
            String rawRecord
    ) {}

    public static String stripBom(String line) {
        if (line != null && !line.isEmpty() && line.charAt(0) == '\uFEFF') {
            return line.substring(1);
        }
        return line;
    }

    public static boolean validateHeader(String headerLine) {
        if (headerLine == null || headerLine.isBlank()) {
            return false;
        }
        List<String> cols = splitCsvLine(stripBom(headerLine));
        if (cols.size() != EXPECTED_HEADERS.size()) {
            return false;
        }
        for (int i = 0; i < EXPECTED_HEADERS.size(); i++) {
            String actual = cols.get(i).trim().replaceAll("\\s+", " ");
            if (!EXPECTED_HEADERS.get(i).equalsIgnoreCase(actual)) {
                return false;
            }
        }
        return true;
    }

    public static ParsedRowResult parse(long rowNumber, String rawLine) {
        String safeRaw = rawLine.length() > 1000 ? rawLine.substring(0, 1000) : rawLine;
        List<String> cols = splitCsvLine(rawLine);
        if (cols.size() != 8) {
            String extId = cols.isEmpty() ? null : truncate(cols.getFirst().trim(), 120);
            return new ParsedRowResult(false, rowNumber, null, extId,
                    "Expected 8 columns, found " + cols.size(), safeRaw);
        }

        String customerId = cols.get(0).trim();
        String firstName = cols.get(1).trim();
        String lastName = cols.get(2).trim();
        String nationalId = cols.get(3).trim();
        String emailRaw = cols.get(4).trim();
        String phoneRaw = cols.get(5).trim();
        String birthRaw = cols.get(6).trim();
        String createdRaw = cols.get(7).trim();

        List<String> errors = new ArrayList<>();

        if (customerId.isEmpty()) {
            errors.add("Customer ID is required");
        } else if (customerId.length() < 2 || customerId.length() > 64) {
            errors.add("Customer ID must be 2-64 characters");
        }

        if (firstName.isEmpty()) {
            errors.add("First Name is required");
        } else if (firstName.length() < 2 || firstName.length() > 60) {
            errors.add("First Name must be 2-60 characters");
        }

        if (lastName.isEmpty()) {
            errors.add("Last Name is required");
        } else if (lastName.length() < 2 || lastName.length() > 60) {
            errors.add("Last Name must be 2-60 characters");
        }

        if (nationalId.isEmpty()) {
            errors.add("National ID is required");
        } else if (!NationalIdValidator.isValid(nationalId)) {
            errors.add("Invalid National ID (must be valid 11-digit T.C. Kimlik No)");
        }

        String normalizedEmail = emailRaw.toLowerCase(Locale.ROOT);
        if (normalizedEmail.isEmpty()) {
            errors.add("Email is required");
        } else if (normalizedEmail.length() > 160 || !EMAIL_PATTERN.matcher(normalizedEmail).matches()) {
            errors.add("Invalid Email format");
        }

        String cleanPhone = normalizePhone(phoneRaw);
        if (phoneRaw.isEmpty()) {
            errors.add("Phone is required");
        } else if (cleanPhone == null) {
            errors.add("Invalid Phone format (expected 10-15 digits)");
        }

        LocalDate birthDate = parseDate(birthRaw);
        if (birthRaw.isEmpty()) {
            errors.add("Birth Date is required");
        } else if (birthDate == null) {
            errors.add("Invalid Birth Date format (expected YYYY-MM-DD)");
        } else if (birthDate.isBefore(MIN_BIRTH_DATE) || birthDate.isAfter(LocalDate.now())) {
            errors.add("Birth Date must be between 1900-01-01 and today");
        }

        Instant createdAt = parseTimestamp(createdRaw);
        if (createdRaw.isEmpty()) {
            errors.add("Created Date is required");
        } else if (createdAt == null) {
            errors.add("Invalid Created Date format (expected ISO-8601 or YYYY-MM-DD)");
        } else if (birthDate != null) {
            LocalDate createdDay = createdAt.atZone(ZoneOffset.UTC).toLocalDate();
            if (createdDay.isBefore(birthDate)) {
                errors.add("Created Date cannot precede Birth Date");
            }
        }

        if (!errors.isEmpty()) {
            return new ParsedRowResult(
                    false,
                    rowNumber,
                    null,
                    customerId.isEmpty() ? null : truncate(customerId, 120),
                    String.join("; ", errors),
                    safeRaw
            );
        }

        return new ParsedRowResult(
                true,
                rowNumber,
                new ValidCustomerRow(
                        rowNumber,
                        customerId,
                        firstName,
                        lastName,
                        nationalId,
                        normalizedEmail,
                        cleanPhone,
                        birthDate,
                        createdAt,
                        safeRaw
                ),
                truncate(customerId, 120),
                null,
                safeRaw
        );
    }

    public static List<String> splitCsvLine(String line) {
        List<String> fields = new ArrayList<>(8);
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    current.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (c == ',' && !inQuotes) {
                fields.add(current.toString());
                current.setLength(0);
            } else {
                current.append(c);
            }
        }
        fields.add(current.toString());
        return fields;
    }

    private static String normalizePhone(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (!(Character.isDigit(c) || c == '+' || c == '-' || c == ' ' || c == '(' || c == ')')) {
                return null;
            }
        }
        String digitsOnly = trimmed.replaceAll("\\D", "");
        if (digitsOnly.length() < 10 || digitsOnly.length() > 15) {
            return null;
        }
        return trimmed.startsWith("+") ? "+" + digitsOnly : digitsOnly;
    }

    private static LocalDate parseDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDate.parse(raw);
        } catch (DateTimeParseException ignored) {
            try {
                return LocalDate.parse(raw, DOT_DATE);
            } catch (DateTimeParseException ignored2) {
                return null;
            }
        }
    }

    private static Instant parseTimestamp(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Instant.parse(raw);
        } catch (DateTimeParseException ignored) {
            try {
                return OffsetDateTime.parse(raw).toInstant();
            } catch (DateTimeParseException ignored2) {
                try {
                    return LocalDateTime.parse(raw).toInstant(ZoneOffset.UTC);
                } catch (DateTimeParseException ignored3) {
                    LocalDate d = parseDate(raw);
                    return d != null ? d.atStartOfDay(ZoneOffset.UTC).toInstant() : null;
                }
            }
        }
    }

    private static String truncate(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }
}
