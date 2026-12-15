package com.sb24.asanzeman.request.domain.port.out;

import com.sb24.asanzeman.request.domain.model.CustomerDeposit;
import java.util.List;

/** The customer's deposits at the bank, read with Yaghut's technical account (D72). */
public interface DepositSourcePort {

    /**
     * @param cif the customer number saved with the request
     * @throws com.sb24.asanzeman.shared.model.TemporarilyUnavailableException Yaghut cannot answer
     */
    List<CustomerDeposit> deposits(String cif);
}
