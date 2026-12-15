package com.sb24.asanzeman.request.infrastructure.external;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.sb24.asanzeman.integration.yaghut.YaghutClient;
import com.sb24.asanzeman.integration.yaghut.YaghutDeposit;
import com.sb24.asanzeman.integration.yaghut.YaghutException;
import com.sb24.asanzeman.integration.yaghut.YaghutSession;
import com.sb24.asanzeman.integration.yaghut.YaghutSessionManager;
import com.sb24.asanzeman.request.domain.model.CustomerDeposit;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.math.BigDecimal;
import java.util.List;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class YaghutDepositSourceTest {

    private static final YaghutSession TECHNICAL = new YaghutSession("TECH", null);

    @Mock
    private YaghutClient client;
    @Mock
    private YaghutSessionManager sessions;

    private YaghutDepositSource source;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        source = new YaghutDepositSource(client, sessions);
        // run the action with the technical account's session, as the real manager does
        when(sessions.withTechnicalSession(any())).thenAnswer(
                call -> ((Function<YaghutSession, Object>) call.getArgument(0)).apply(TECHNICAL));
    }

    @Test
    void readsTheDepositsOfTheCustomerNumberWithTheTechnicalAccount() {
        when(client.deposits(TECHNICAL, "555")).thenReturn(List.of(new YaghutDeposit("D-1", "SHORT_ACCOUNT", 12L,
                "INDIVIDUAL", "OWNER_OF_DEPOSIT_AND_SIGNATURE", "OPEN", "IRR", "ACTUAL", new BigDecimal("100"))));

        assertThat(source.deposits("555")).containsExactly(new CustomerDeposit("D-1", "SHORT_ACCOUNT", 12L,
                "INDIVIDUAL", "OWNER_OF_DEPOSIT_AND_SIGNATURE", "OPEN", "IRR", "ACTUAL", new BigDecimal("100")));
    }

    @Test
    void anyFaultYaghutGivesBackIsTechnical() {
        when(client.deposits(TECHNICAL, "555"))
                .thenThrow(new YaghutException(YaghutException.Fault.INVALID_CUSTOMER, "none"));

        assertThatThrownBy(() -> source.deposits("555")).isInstanceOf(TemporarilyUnavailableException.class);
    }
}
