package com.sb24.asanzeman.request.domain.port.in;

/** «انصراف» from a request nobody at the branch has taken, or a revocation request for one in action or issued (4.2, D66). */
public interface CancelRequestUseCase {

    /**
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotFoundException            unknown, or another agency's
     * @throws com.sb24.asanzeman.request.domain.model.RequestBusyException                 another user holds the row
     * @throws com.sb24.asanzeman.request.domain.model.RequestNotCancellableException       already finished
     * @throws com.sb24.asanzeman.request.domain.model.RequestActionChangedException        the status no longer allows
     *                                                                                      the confirmed action (D86)
     */
    CancelRequestResult cancel(CancelRequestCommand command);
}
