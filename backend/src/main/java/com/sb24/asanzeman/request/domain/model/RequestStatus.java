package com.sb24.asanzeman.request.domain.model;

/**
 * The statuses of a request (4, SRS). There is no {@code EXPIRED} (D19). The transitions between them are added
 * phase by phase, each with its own tests: registration (Phase 2) only creates {@code REGISTERED_AT_AGENCY}.
 */
public enum RequestStatus {
    /** ثبت درخواست در پنل آژانس: registered by the agency, waiting for the customer to complete it. */
    REGISTERED_AT_AGENCY,
    PENDING_BRANCH_REVIEW,
    UNDER_ACTION,
    ISSUED,
    /**
     * در انتظار بررسی درخواست ابطال ضمانت‌نامه: the agency asked to revoke the issued guarantee and it waits in the
     * branch's revocation queue, held by nobody (D65, D73).
     */
    REVOCATION_PENDING,
    /**
     * در حال اقدام ابطال: a branch user took the revocation with «اقدام» (D73). It is {@code REVOKED} once they confirm
     * it, {@code ISSUED} again if they reject it, back in {@code REVOCATION_PENDING} on «لغو اقدام» or an idle release.
     */
    REVOCATION_UNDER_ACTION,
    REJECTED,
    /** لغو شده: withdrawn by the agency before «اقدام». */
    CANCELLED,
    /** ابطال شده: the branch revoked the guarantee in Farangin and confirmed it. */
    REVOKED
}
