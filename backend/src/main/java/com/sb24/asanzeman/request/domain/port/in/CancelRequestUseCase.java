package com.sb24.asanzeman.request.domain.port.in;

/** «انصراف» from a request that is not issued yet, or a revocation request for an issued one (4.2, D64). */
public interface CancelRequestUseCase {

    /**
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotFoundException            unknown, or another agency's
     * @throws com.sb24.asanzeman.request.domain.model.RequestBusyException                 another user holds the row
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotCancellableException       already finished
     * @throws com.sb24.asanzeman.request.domain.model.RequestUnderReviewException          the branch is reviewing it
     */
    CancelRequestResult cancel(CancelRequestCommand command);
}
