package io.github.abdullahberkeozder.finflow.profile;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/profile")
public class ProfileController {
    private final ProfileService profileService;

    public ProfileController(ProfileService profileService) {
        this.profileService = profileService;
    }

    public record UpdateProfileRequest(
            @Size(min = 2, max = 120) String fullName,
            @Size(max = 40) String phone,
            @Size(max = 180) String streetAddress,
            @Size(max = 80) String city,
            @Size(max = 80) String stateRegion,
            @Size(max = 24) String zipCode,
            Boolean twoFactorEnabled,
            Boolean biometricEnabled,
            Boolean emailNotifications,
            Boolean smsAlerts,
            Boolean pushNotifications
    ) {}

    public record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @Size(min = 8, max = 72) String newPassword
    ) {}

    @GetMapping
    public ProfileService.ProfileDto get(@AuthenticationPrincipal CustomerPrincipal principal) {
        return profileService.get(principal.id());
    }

    @PatchMapping
    public ProfileService.ProfileDto update(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody UpdateProfileRequest req
    ) {
        return profileService.update(
                principal.id(), req.fullName(), req.phone(), req.streetAddress(),
                req.city(), req.stateRegion(), req.zipCode(),
                req.twoFactorEnabled(), req.biometricEnabled(),
                req.emailNotifications(), req.smsAlerts(), req.pushNotifications()
        );
    }

    @PostMapping("/password")
    public Map<String, String> changePassword(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody ChangePasswordRequest req
    ) {
        profileService.changePassword(principal.id(), req.currentPassword(), req.newPassword());
        return Map.of("status", "UPDATED", "message", "Password updated successfully.");
    }
}
