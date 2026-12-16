package com.sb24.asanzeman.request.domain.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sb24.asanzeman.shared.model.Rials;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class CustomerRequestDetailsTest {

    private static final RequestDetails DETAILS = new RequestDetails(new RequestSummary(UUID.randomUUID(), "1",
            RequestType.ISSUANCE, RequestStatus.PENDING_BRANCH_REVIEW, "1000000011", "555", "Ali", 1, "0123", "Main",
            LocalDate.of(2027, 1, 20), Instant.now(), "Sky", "09121234567"), List.of());

    @Test
    void keepsItsOwnCopyOfTheCollateral() {
        var chosen = new ArrayList<>(List.of(new CollateralAllocation("D-100", CollateralKind.CASH, PriceClass.CHEAP,
                20, BigDecimal.ONE, Rials.of(16_000_000), Rials.of(16_000_000))));

        var details = new CustomerRequestDetails(DETAILS, chosen);
        chosen.clear();

        assertThat(details.collateral()).hasSize(1);
        assertThatThrownBy(() -> details.collateral().clear()).isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    void noCollateralUntilTheCustomerChoosesIt() {
        assertThat(new CustomerRequestDetails(DETAILS, List.of()).collateral()).isEmpty();
    }
}
