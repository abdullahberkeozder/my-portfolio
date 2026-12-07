package io.github.abdullahberkeozder.finflow.auth;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

@Service
public class AuthService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;

    public AuthService(JdbcTemplate jdbc, PasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
    }

    public record AuthUserDto(UUID id, String fullName, String email, String role, String tier) {}
    public record AuthResponse(AuthUserDto user, String basicToken) {}
    public record DemoUserSummary(UUID id, String fullName, String email, String tier) {}

    @Transactional
    public AuthResponse register(String fullName, String email, String password) {
        String normalizedEmail = email.trim().toLowerCase();
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE LOWER(email) = ?",
                Integer.class,
                normalizedEmail
        );
        if (existing != null && existing > 0) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_EXISTS", "An account with this email already exists.");
        }

        UUID id = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO customers (id, full_name, email, password_hash, role, tier) VALUES (?, ?, ?, ?, 'CUSTOMER', 'Premium Member')",
                id, fullName.trim(), normalizedEmail, encoder.encode(password)
        );

        // Open default USD and TRY accounts for new users
        String suffix = String.valueOf(Math.abs(id.hashCode()) % 9000 + 1000);
        jdbc.update(
                "INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, ?, ?, 'USD', 0, 'ACTIVE')",
                UUID.randomUUID(), id, "Main USD Account", "FF-USD-" + suffix + "-01"
        );
        jdbc.update(
                "INSERT INTO accounts (id, customer_id, name, account_number, currency, balance_minor, status) VALUES (?, ?, ?, ?, 'TRY', 0, 'ACTIVE')",
                UUID.randomUUID(), id, "Main TRY Account", "FF-TRY-" + suffix + "-02"
        );

        return new AuthResponse(
                new AuthUserDto(id, fullName.trim(), normalizedEmail, "CUSTOMER", "Premium Member"),
                encodeBasic(normalizedEmail, password)
        );
    }

    public AuthResponse login(String email, String password) {
        List<CustomerPrincipal> rows = jdbc.query(
                "SELECT id, full_name, email, password_hash, role, tier FROM customers WHERE LOWER(email) = LOWER(?)",
                (rs, rowNum) -> new CustomerPrincipal(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("full_name"),
                        rs.getString("email"),
                        rs.getString("password_hash"),
                        rs.getString("role"),
                        rs.getString("tier")
                ),
                email.trim()
        );
        if (rows.isEmpty() || !encoder.matches(password, rows.getFirst().passwordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email or password.");
        }
        CustomerPrincipal user = rows.getFirst();
        return new AuthResponse(
                new AuthUserDto(user.id(), user.fullName(), user.email(), user.role(), user.tier()),
                encodeBasic(user.email(), password)
        );
    }

    public List<DemoUserSummary> listDemoUsers() {
        return jdbc.query(
                "SELECT id, full_name, email, tier FROM customers WHERE email IN ('alex@finflow.demo', 'sarah@finflow.demo') ORDER BY email",
                (rs, rowNum) -> new DemoUserSummary(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("full_name"),
                        rs.getString("email"),
                        rs.getString("tier")
                )
        );
    }

    public AuthResponse demoLogin(String email) {
        if (!"alex@finflow.demo".equalsIgnoreCase(email) && !"sarah@finflow.demo".equalsIgnoreCase(email)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NOT_DEMO_USER", "Selected user is not a demo account.");
        }
        return login(email, DemoSeeder.DEMO_PASSWORD);
    }

    private static String encodeBasic(String email, String password) {
        String raw = email + ":" + password;
        return "Basic " + Base64.getEncoder().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }
}
