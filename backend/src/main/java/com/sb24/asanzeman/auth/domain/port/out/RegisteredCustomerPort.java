package com.sb24.asanzeman.auth.domain.port.out;

import com.sb24.asanzeman.auth.domain.model.RegisteredCustomer;
import java.util.Optional;

/** Whether an agency has registered a request for a customer, and the mobile of their newest one (D72, D21). */
public interface RegisteredCustomerPort {

    /** @return empty when no request, in any status, has this national code */
    Optional<RegisteredCustomer> find(String nationalCode);
}
