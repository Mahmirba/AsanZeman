package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.port.in.AdminReferenceUseCase;
import com.sb24.asanzeman.shared.web.BankApi;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The agencies for the report's «عنوان آژانس هواپیمایی» list (SRS UC-AZS-14): code and name of every agency, switched
 * off ones too, since their old requests are still in the report. Branch and admin users.
 */
@BankApi
@RestController
@RequestMapping("/api/branch")
@PreAuthorize("hasAnyRole('BRANCH','ADMIN')")
public class BranchAgencyController {

    private final AdminReferenceUseCase reference;

    public BranchAgencyController(AdminReferenceUseCase reference) {
        this.reference = reference;
    }

    public record Agency(String code, String name) {
    }

    @GetMapping("/agencies")
    public List<Agency> agencies() {
        return reference.agencies().stream().map(a -> new Agency(a.data().code(), a.data().name())).toList();
    }
}
