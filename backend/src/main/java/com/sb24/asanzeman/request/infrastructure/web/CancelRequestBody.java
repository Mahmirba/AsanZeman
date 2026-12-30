package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.model.AgencyAction;
import jakarta.validation.constraints.NotNull;

/** The action the agency confirmed (D86): {@code CANCEL} for «انصراف», {@code REVOKE} for «ثبت درخواست ابطال». */
public record CancelRequestBody(@NotNull AgencyAction action) {
}
