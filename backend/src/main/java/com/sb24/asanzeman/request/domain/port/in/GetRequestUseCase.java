package com.sb24.asanzeman.request.domain.port.in;

import com.sb24.asanzeman.request.domain.model.AgencyRequestDetails;
import java.util.UUID;

public interface GetRequestUseCase {

    /**
     * The request, its companions and the inquiries of its latest run.
     *
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotFoundException unknown, or another agency's
     */
    AgencyRequestDetails get(UUID agencyId, UUID requestId);
}
