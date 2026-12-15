package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.shared.validation.IranianNationalCode;
import jakarta.validation.constraints.NotBlank;

/** Body of {@code POST /api/auth/customer/login}: the customer's national code and the ARcaptcha token (D72). */
public record CustomerLoginRequest(@NotBlank @IranianNationalCode String nationalCode, @NotBlank String arcaptchaToken) {
}
