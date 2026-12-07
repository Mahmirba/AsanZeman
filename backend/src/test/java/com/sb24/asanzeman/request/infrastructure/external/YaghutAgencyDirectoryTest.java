package com.sb24.asanzeman.request.infrastructure.external;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.sb24.asanzeman.integration.yaghut.YaghutClient;
import com.sb24.asanzeman.integration.yaghut.YaghutCustomer;
import com.sb24.asanzeman.integration.yaghut.YaghutException;
import com.sb24.asanzeman.integration.yaghut.YaghutSession;
import com.sb24.asanzeman.integration.yaghut.YaghutSessionManager;
import com.sb24.asanzeman.request.domain.model.AgencyProfile;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class YaghutAgencyDirectoryTest {

    private static final YaghutSession TECHNICAL = new YaghutSession("TECH", null);
    private static final String NATIONAL_ID = "10101234567";

    @Mock
    private YaghutClient client;
    @Mock
    private YaghutSessionManager sessions;

    private YaghutAgencyDirectory directory;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        directory = new YaghutAgencyDirectory(client, sessions);
        // run the action with the technical account's session, as the real manager does
        when(sessions.withTechnicalSession(any())).thenAnswer(
                call -> ((Function<YaghutSession, Object>) call.getArgument(0)).apply(TECHNICAL));
    }

    @Test
    void asksYaghutWithTheTechnicalAccountAndKeepsTheNameAddressAndMobileAsTheContactNumber() {
        when(client.customerDetailInfo(TECHNICAL, NATIONAL_ID)).thenReturn(new YaghutCustomer("9001", NATIONAL_ID,
                null, null, "Sky Travel Co", null, null, "02188776655", null, null, null, "LEGAL", null,
                "Tehran, Azadi St"));

        assertThat(directory.find(NATIONAL_ID)).contains(new AgencyProfile(NATIONAL_ID, "9001", "Sky Travel Co",
                "Tehran, Azadi St", "02188776655"));
    }

    @Test
    void aNationalIdYaghutDoesNotKnowIsNoAgency() {
        when(client.customerDetailInfo(TECHNICAL, NATIONAL_ID))
                .thenThrow(new YaghutException(YaghutException.Fault.INVALID_CUSTOMER, "m"));

        assertThat(directory.find(NATIONAL_ID)).isEmpty();
    }

    @Test
    void anyOtherFaultIsTechnical() {
        when(client.customerDetailInfo(TECHNICAL, NATIONAL_ID))
                .thenThrow(new YaghutException(YaghutException.Fault.SUSPECTED_CUSTOMER, "m"));

        assertThatThrownBy(() -> directory.find(NATIONAL_ID)).isInstanceOf(TemporarilyUnavailableException.class);
    }
}
