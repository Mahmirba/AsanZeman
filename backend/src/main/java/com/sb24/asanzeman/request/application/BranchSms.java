package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.inquiry.domain.port.in.InquiryRunUseCase;
import com.sb24.asanzeman.request.domain.model.Request;
import com.sb24.asanzeman.request.domain.port.out.AgencyRegistryPort;
import com.sb24.asanzeman.request.domain.port.out.BranchRepositoryPort;
import com.sb24.asanzeman.request.domain.port.out.CustomerNotifierPort;
import com.sb24.asanzeman.request.domain.service.Salutation;
import com.sb24.asanzeman.shared.model.JalaliDate;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * The SMS messages the branch's decisions send (6.4): to the customer, with the agency, the branch, the date and the
 * salutation filled in, and to the agency about a revocation. It only prepares and queues them, in the caller's
 * transaction, so a message is sent only if the decision commits.
 */
@Service
class BranchSms {

    private final CustomerNotifierPort notifier;
    private final AgencyRegistryPort agencies;
    private final BranchRepositoryPort branches;
    private final InquiryRunUseCase inquiries;
    private final Clock clock;

    BranchSms(CustomerNotifierPort notifier, AgencyRegistryPort agencies, BranchRepositoryPort branches,
            InquiryRunUseCase inquiries, Clock clock) {
        this.notifier = notifier;
        this.agencies = agencies;
        this.branches = branches;
        this.inquiries = inquiries;
        this.clock = clock;
    }

    /** The branch recorded the guarantee number: the customer is told the guarantee is issued. */
    void issued(Request issuance) {
        notifier.guaranteeIssued(issuance.id(), issuance.customer().mobile(), agencyName(issuance),
                branchName(issuance), today(), salutation(issuance, issuance.id()));
    }

    /** The branch rejected an issuance request. */
    void issuanceRejected(Request issuance) {
        notifier.requestRejected(issuance.id(), issuance.customer().mobile(), agencyName(issuance),
                branchName(issuance), today(), salutation(issuance, issuance.id()));
    }

    /** The branch did not approve the revocation: the customer and the agency are told. */
    void revocationRejected(Request request) {
        notifier.revocationRejected(request.id(), request.customer().mobile(), agencyName(request),
                branchName(request), today(), salutation(request, request.id()));
        notifier.agencyRevocationRejected(request.id(), agencyMobile(request), request.trackingCode().value(),
                branchName(request), today());
    }

    /** The guarantee was revoked: the customer and the agency are told, the agency by the request's tracking code. */
    void revoked(Request request) {
        notifier.guaranteeRevoked(request.id(), request.customer().mobile(), agencyName(request),
                branchName(request), today(), salutation(request, request.id()));
        notifier.agencyRevocationCompleted(request.id(), agencyMobile(request), request.trackingCode().value(),
                branchName(request), today());
    }

    private String agencyName(Request request) {
        return agencies.find(request.agencyId()).map(a -> a.name()).orElse("");
    }

    private String agencyMobile(Request request) {
        return agencies.find(request.agencyId()).map(a -> a.mobile()).orElse(null);
    }

    private String branchName(Request request) {
        return branches.nameOf(request.branchCode()).orElse(request.branchCode());
    }

    /** The customer's gender is from the request's inquiries. */
    private String salutation(Request request, UUID issuanceId) {
        String gender = inquiries.genderOf(issuanceId).map(Enum::name).orElse(null);
        return Salutation.line(gender, request.customer().fullName());
    }

    private String today() {
        return JalaliDate.ofInstant(clock.instant()).toSlashed();
    }
}
