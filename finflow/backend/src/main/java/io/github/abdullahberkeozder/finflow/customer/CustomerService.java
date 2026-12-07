package io.github.abdullahberkeozder.finflow.customer;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class CustomerService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;

    public CustomerService(JdbcTemplate jdbc, PasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
    }

    public record CustomerDto(
            UUID id,
            String fullName,
            String email,
            String role,
            String tier,
            long accountCount,
            Instant createdAt
    ) {}

    public List<CustomerDto> listAll(String search) {
        StringBuilder sql = new StringBuilder(
                """
                SELECT c.id, c.full_name, c.email, c.role, c.tier, c.created_at,
                       (SELECT COUNT(*) FROM accounts a WHERE a.customer_id = c.id) AS account_count
                FROM customers c
                """
        );
        List<Object> params = new ArrayList<>();
        if (search != null && !search.isBlank()) {
            String pattern = "%" + search.trim().toLowerCase() + "%";
            sql.append(" WHERE LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ?");
            params.add(pattern);
            params.add(pattern);
        }
        sql.append(" ORDER BY c.created_at DESC");
        return jdbc.query(sql.toString(), (rs, rowNum) -> mapRow(rs), params.toArray());
    }

    public CustomerDto getAuthorized(CustomerPrincipal principal, UUID customerId) {
        if (!principal.isAdmin() && !principal.id().equals(customerId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have access to this customer.");
        }
        List<CustomerDto> rows = jdbc.query(
                """
                SELECT c.id, c.full_name, c.email, c.role, c.tier, c.created_at,
                       (SELECT COUNT(*) FROM accounts a WHERE a.customer_id = c.id) AS account_count
                FROM customers c
                WHERE c.id = ?
                """,
                (rs, rowNum) -> mapRow(rs),
                customerId
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "CUSTOMER_NOT_FOUND", "Customer not found.");
        }
        return rows.getFirst();
    }

    @Transactional
    public CustomerDto create(String fullName, String email, String password, String tier) {
        String normalizedEmail = email.trim().toLowerCase();
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE LOWER(email) = ?",
                Integer.class,
                normalizedEmail
        );
        if (existing != null && existing > 0) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_EXISTS", "A customer with this email already exists.");
        }
        UUID id = UUID.randomUUID();
        String cleanTier = (tier == null || tier.isBlank()) ? "Standard Member" : tier.trim();
        jdbc.update(
                "INSERT INTO customers (id, full_name, email, password_hash, role, tier) VALUES (?, ?, ?, ?, 'CUSTOMER', ?)",
                id, fullName.trim(), normalizedEmail, encoder.encode(password), cleanTier
        );
        return new CustomerDto(id, fullName.trim(), normalizedEmail, "CUSTOMER", cleanTier, 0L, Instant.now());
    }

    @Transactional
    public CustomerDto update(CustomerPrincipal principal, UUID customerId, String fullName, String tier) {
        CustomerDto current = getAuthorized(principal, customerId);
        String nextName = (fullName != null && !fullName.isBlank()) ? fullName.trim() : current.fullName();
        String nextTier = (principal.isAdmin() && tier != null && !tier.isBlank()) ? tier.trim() : current.tier();
        jdbc.update("UPDATE customers SET full_name = ?, tier = ? WHERE id = ?", nextName, nextTier, customerId);
        return getAuthorized(principal, customerId);
    }

    private CustomerDto mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new CustomerDto(
                UUID.fromString(rs.getString("id")),
                rs.getString("full_name"),
                rs.getString("email"),
                rs.getString("role"),
                rs.getString("tier"),
                rs.getLong("account_count"),
                rs.getTimestamp("created_at").toInstant()
        );
    }
}
