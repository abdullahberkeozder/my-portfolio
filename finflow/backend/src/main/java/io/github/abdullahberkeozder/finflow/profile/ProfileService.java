package io.github.abdullahberkeozder.finflow.profile;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
public class ProfileService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;

    public ProfileService(JdbcTemplate jdbc, PasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
    }

    public record ProfileDto(
            UUID id,
            String fullName,
            String email,
            String tier,
            String phone,
            String streetAddress,
            String city,
            String stateRegion,
            String zipCode,
            boolean twoFactorEnabled,
            boolean biometricEnabled,
            boolean emailNotifications,
            boolean smsAlerts,
            boolean pushNotifications
    ) {}

    public ProfileDto get(UUID customerId) {
        List<ProfileDto> rows = jdbc.query(
                """
                SELECT id, full_name, email, tier, phone, street_address, city, state_region, zip_code,
                       two_factor_enabled, biometric_enabled, email_notifications, sms_alerts, push_notifications
                FROM customers
                WHERE id = ?
                """,
                (rs, rowNum) -> new ProfileDto(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("full_name"),
                        rs.getString("email"),
                        rs.getString("tier"),
                        rs.getString("phone"),
                        rs.getString("street_address"),
                        rs.getString("city"),
                        rs.getString("state_region"),
                        rs.getString("zip_code"),
                        rs.getBoolean("two_factor_enabled"),
                        rs.getBoolean("biometric_enabled"),
                        rs.getBoolean("email_notifications"),
                        rs.getBoolean("sms_alerts"),
                        rs.getBoolean("push_notifications")
                ),
                customerId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "PROFILE_NOT_FOUND", "Customer profile not found.");
        }
        return rows.getFirst();
    }

    @Transactional
    public ProfileDto update(UUID customerId, String fullName, String phone, String streetAddress,
                             String city, String stateRegion, String zipCode,
                             Boolean twoFactorEnabled, Boolean biometricEnabled,
                             Boolean emailNotifications, Boolean smsAlerts, Boolean pushNotifications) {
        ProfileDto cur = get(customerId);
        jdbc.update(
                """
                UPDATE customers
                SET full_name = ?, phone = ?, street_address = ?, city = ?, state_region = ?, zip_code = ?,
                    two_factor_enabled = ?, biometric_enabled = ?,
                    email_notifications = ?, sms_alerts = ?, push_notifications = ?
                WHERE id = ?
                """,
                (fullName != null && !fullName.isBlank()) ? fullName.trim() : cur.fullName(),
                phone != null ? phone.trim() : cur.phone(),
                streetAddress != null ? streetAddress.trim() : cur.streetAddress(),
                city != null ? city.trim() : cur.city(),
                stateRegion != null ? stateRegion.trim() : cur.stateRegion(),
                zipCode != null ? zipCode.trim() : cur.zipCode(),
                twoFactorEnabled != null ? twoFactorEnabled : cur.twoFactorEnabled(),
                biometricEnabled != null ? biometricEnabled : cur.biometricEnabled(),
                emailNotifications != null ? emailNotifications : cur.emailNotifications(),
                smsAlerts != null ? smsAlerts : cur.smsAlerts(),
                pushNotifications != null ? pushNotifications : cur.pushNotifications(),
                customerId
        );
        return get(customerId);
    }

    @Transactional
    public void changePassword(UUID customerId, String currentPassword, String newPassword) {
        String storedHash = jdbc.queryForObject("SELECT password_hash FROM customers WHERE id = ?", String.class, customerId);
        if (storedHash == null || !encoder.matches(currentPassword, storedHash)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PASSWORD", "Current password is incorrect.");
        }
        jdbc.update("UPDATE customers SET password_hash = ? WHERE id = ?", encoder.encode(newPassword), customerId);
    }
}
