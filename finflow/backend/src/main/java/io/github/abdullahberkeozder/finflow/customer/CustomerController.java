package io.github.abdullahberkeozder.finflow.customer;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import io.github.abdullahberkeozder.finflow.common.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/customers")
public class CustomerController {
    private final CustomerService customerService;

    public CustomerController(CustomerService customerService) {
        this.customerService = customerService;
    }

    public record CreateCustomerRequest(
            @NotBlank @Size(min = 2, max = 120) String fullName,
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @Size(max = 32) String tier
    ) {}

    public record UpdateCustomerRequest(
            @Size(min = 2, max = 120) String fullName,
            @Size(max = 32) String tier
    ) {}

    @GetMapping
    public List<CustomerService.CustomerDto> list(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @RequestParam(required = false) String search
    ) {
        if (!principal.isAdmin()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ADMIN_REQUIRED", "Only administrators can list all customers.");
        }
        return customerService.listAll(search);
    }

    @GetMapping("/{customerId}")
    public CustomerService.CustomerDto get(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID customerId
    ) {
        return customerService.getAuthorized(principal, customerId);
    }

    @PostMapping
    public ResponseEntity<CustomerService.CustomerDto> create(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @Valid @RequestBody CreateCustomerRequest req
    ) {
        if (!principal.isAdmin()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ADMIN_REQUIRED", "Only administrators can create customers directly.");
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(customerService.create(req.fullName(), req.email(), req.password(), req.tier()));
    }

    @PatchMapping("/{customerId}")
    public CustomerService.CustomerDto update(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID customerId,
            @Valid @RequestBody UpdateCustomerRequest req
    ) {
        return customerService.update(principal, customerId, req.fullName(), req.tier());
    }
}
