package io.github.abdullahberkeozder.finflow;

import io.github.abdullahberkeozder.finflow.common.ApiException;
import io.github.abdullahberkeozder.finflow.common.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;

import java.lang.reflect.Method;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void formatsApiExceptionAsRfc7807ProblemDetail() {
        ResponseEntity<ProblemDetail> response = handler.handleApi(
                new ApiException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "Payload mismatch")
        );

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getTitle()).isEqualTo("IDEMPOTENCY_CONFLICT");
        assertThat(response.getBody().getDetail()).isEqualTo("Payload mismatch");
        assertThat(response.getBody().getProperties()).containsEntry("code", "IDEMPOTENCY_CONFLICT");
    }

    @Test
    void returnsStructuredFieldErrorsForValidationFailures() throws Exception {
        BeanPropertyBindingResult binding = new BeanPropertyBindingResult(new Object(), "transferRequest");
        binding.addError(new FieldError("transferRequest", "amount", -10, false, null, null, "must be greater than or equal to 0.01"));
        binding.addError(new FieldError("transferRequest", "targetAccountNumber", "", false, null, null, "must not be blank"));

        Method dummy = GlobalExceptionHandlerTest.class.getDeclaredMethod("dummyTarget", String.class);
        MethodArgumentNotValidException ex = new MethodArgumentNotValidException(new MethodParameter(dummy, 0), binding);

        ResponseEntity<ProblemDetail> response = handler.handleValidation(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getTitle()).isEqualTo("VALIDATION_ERROR");

        @SuppressWarnings("unchecked")
        List<GlobalExceptionHandler.FieldErrorDetail> errors =
                (List<GlobalExceptionHandler.FieldErrorDetail>) response.getBody().getProperties().get("fieldErrors");
        assertThat(errors).hasSize(2);
        assertThat(errors.get(0).field()).isEqualTo("amount");
        assertThat(errors.get(0).rejectedValue()).isEqualTo(-10);
        assertThat(errors.get(1).field()).isEqualTo("targetAccountNumber");
    }

    @SuppressWarnings("unused")
    private void dummyTarget(String arg) {}
}
