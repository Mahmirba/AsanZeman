package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.shared.web.PublicApi;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What the customer's «شرایط و ضوابط» page needs from the server (SRS UC-AZS-9, step 5; D68): the issuance fee in
 * rials, set by {@code azs.request.issuance-fee}. Only a CUSTOMER session may call it.
 */
@PublicApi
@RestController
@RequestMapping("/api/customer/terms")
@PreAuthorize("hasRole('CUSTOMER')")
public class CustomerTermsController {

    /** The issuance fee in whole rials. */
    public record TermsResponse(long issuanceFee) {
    }

    private final TermsResponse terms;

    public CustomerTermsController(@Value("${azs.request.issuance-fee}") long issuanceFee) {
        if (issuanceFee <= 0) {
            throw new IllegalStateException("azs.request.issuance-fee must be a positive number of rials");
        }
        this.terms = new TermsResponse(issuanceFee);
    }

    @GetMapping
    public TermsResponse terms() {
        return terms;
    }
}
