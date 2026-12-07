package com.sb24.asanzeman.request.domain.model;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * One row of the agency's tracking list (SRS UC-AZS-13), of the customer's list and of the branch's queues and report
 * (UC-AZS-14), with what happened to the request since it was registered.
 */
public record RequestSummary(UUID id, String trackingCode, RequestType type, RequestStatus status,
        String customerCode, String customerCif, String customerName, long amount, String branchCode,
        String branchName, LocalDate dueDate, Instant registeredAt, String agencyName, String customerMobile,
        RequestMilestones milestones) {

    public RequestSummary {
        milestones = milestones == null ? RequestMilestones.NONE : milestones;
    }

    /** A request nothing has happened to since it was registered. */
    public RequestSummary(UUID id, String trackingCode, RequestType type, RequestStatus status, String customerCode,
            String customerCif, String customerName, long amount, String branchCode, String branchName,
            LocalDate dueDate, Instant registeredAt, String agencyName, String customerMobile) {
        this(id, trackingCode, type, status, customerCode, customerCif, customerName, amount, branchCode, branchName,
                dueDate, registeredAt, agencyName, customerMobile, RequestMilestones.NONE);
    }
}
