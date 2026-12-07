package io.github.abdullahberkeozder.finflow.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    public record RegisterRequest(
            @NotBlank @Size(min = 2, max = 120) String fullName,
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 72) String password
    ) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password
    ) {}

    public record DemoLoginRequest(@NotBlank @Email String email) {}

    public record ResetRequest(@NotBlank @Email String email) {}

    @PostMapping("/register")
    public ResponseEntity<AuthService.AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(authService.register(request.fullName(), request.email(), request.password()));
    }

    @PostMapping("/login")
    public AuthService.AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request.email(), request.password());
    }

    @GetMapping("/demo-users")
    public List<AuthService.DemoUserSummary> demoUsers() {
        return authService.listDemoUsers();
    }

    @PostMapping("/demo-login")
    public AuthService.AuthResponse demoLogin(@Valid @RequestBody DemoLoginRequest request) {
        return authService.demoLogin(request.email());
    }

    @PostMapping("/reset-password")
    public Map<String, String> resetPassword(@Valid @RequestBody ResetRequest request) {
        return Map.of(
                "status", "SENT",
                "message", "If an account exists for " + request.email() + ", a password reset link has been sent."
        );
    }

    @GetMapping("/me")
    public AuthService.AuthUserDto me(@AuthenticationPrincipal CustomerPrincipal principal) {
        return new AuthService.AuthUserDto(
                principal.id(), principal.fullName(), principal.email(), principal.role(), principal.tier()
        );
    }
}
