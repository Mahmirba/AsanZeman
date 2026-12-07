package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.model.BranchSearchCriteria;
import com.sb24.asanzeman.request.domain.model.InvalidRequestDataException;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.shared.model.NationalCode;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The branch's search filters as the panel sends them, turned into a search. Dates are Jalali {@code yyyy/MM/dd}: "from"
 * is the start of that day in Tehran, "to" includes the whole of that day. The branch is added later, from the user.
 */
final class BranchFilters {

    private static final Pattern AGENCY_CODE = Pattern.compile("[0-9]{4}");

    private BranchFilters() {
    }

    /** What the panel may send; every field is optional. */
    record Query(List<String> status, List<String> type, String nationalCode, String customerNumber,
            String trackingCode, String name, List<String> agency, String registeredFrom, String registeredTo) {
    }

    static BranchSearchCriteria of(Query q) {
        String code = RequestFilters.blankToNull(q.nationalCode());
        if (code != null) {
            code = NationalCode.parse(code)
                    .orElseThrow(() -> new InvalidRequestDataException("the national code is not valid")).value();
        }
        return new BranchSearchCriteria(null, statuses(q.status()), code,
                RequestFilters.blankToNull(q.customerNumber()), RequestFilters.blankToNull(q.trackingCode()),
                RequestFilters.startOf(q.registeredFrom(), 0), RequestFilters.startOf(q.registeredTo(), 1),
                RequestFilters.types(q.type()), RequestFilters.blankToNull(q.name()), agencies(q.agency()));
    }

    private static Set<RequestStatus> statuses(List<String> statuses) {
        if (statuses == null) {
            return Set.of();
        }
        try {
            return statuses.stream().map(s -> RequestStatus.valueOf(s.trim().toUpperCase()))
                    .collect(Collectors.toSet());
        } catch (IllegalArgumentException e) {
            throw new InvalidRequestDataException("a status is one of the request statuses");
        }
    }

    private static Set<String> agencies(List<String> codes) {
        if (codes == null) {
            return Set.of();
        }
        Set<String> trimmed = codes.stream().map(String::trim).collect(Collectors.toSet());
        if (!trimmed.stream().allMatch(c -> AGENCY_CODE.matcher(c).matches())) {
            throw new InvalidRequestDataException("an agency is its 4-digit code");
        }
        return trimmed;
    }
}
