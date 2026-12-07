package io.github.abdullahberkeozder.finflow.ingestion;

/**
 * Zero-allocation validator for 11-digit Turkish Republic National ID (T.C. Kimlik No).
 */
public final class NationalIdValidator {
    private NationalIdValidator() {}

    public static boolean isValid(String raw) {
        if (raw == null || raw.length() != 11) {
            return false;
        }
        int[] digits = new int[11];
        for (int i = 0; i < 11; i++) {
            char c = raw.charAt(i);
            if (c < '0' || c > '9') {
                return false;
            }
            digits[i] = c - '0';
        }
        if (digits[0] == 0) {
            return false;
        }
        int oddSum = digits[0] + digits[2] + digits[4] + digits[6] + digits[8];
        int evenSum = digits[1] + digits[3] + digits[5] + digits[7];
        int d10 = ((7 * oddSum - evenSum) % 10 + 10) % 10;
        if (d10 != digits[9]) {
            return false;
        }
        int firstTenSum = 0;
        for (int i = 0; i < 10; i++) {
            firstTenSum += digits[i];
        }
        return (firstTenSum % 10) == digits[10];
    }
}
