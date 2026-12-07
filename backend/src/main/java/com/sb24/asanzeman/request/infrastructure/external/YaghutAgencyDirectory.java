package com.sb24.asanzeman.request.infrastructure.external;

import com.sb24.asanzeman.integration.yaghut.YaghutClient;
import com.sb24.asanzeman.integration.yaghut.YaghutCustomer;
import com.sb24.asanzeman.integration.yaghut.YaghutException;
import com.sb24.asanzeman.integration.yaghut.YaghutSessionManager;
import com.sb24.asanzeman.request.domain.model.AgencyProfile;
import com.sb24.asanzeman.request.domain.port.out.AgencyDirectoryPort;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * The admin's agency lookup (D61, SRS UC-AZS-7): Yaghut {@code customerDetailInfo} with the national ID, on the
 * technical account, because the admin is a bank user with no Yaghut session of their own. A national ID Yaghut does
 * not know ({@code InvalidCustomerWSException}) is no agency; any other fault is a technical one. The name is Yaghut's
 * full name: first and last name, or the title of a company.
 */
@Component
public class YaghutAgencyDirectory implements AgencyDirectoryPort {

    private static final String SERVICE = "Yaghut";

    private final YaghutClient client;
    private final YaghutSessionManager sessions;

    public YaghutAgencyDirectory(YaghutClient client, YaghutSessionManager sessions) {
        this.client = client;
        this.sessions = sessions;
    }

    @Override
    public Optional<AgencyProfile> find(String nationalId) {
        YaghutCustomer c;
        try {
            c = sessions.withTechnicalSession(session -> client.customerDetailInfo(session, nationalId));
        } catch (YaghutException e) {
            if (e.fault() == YaghutException.Fault.INVALID_CUSTOMER) {
                return Optional.empty();
            }
            throw new TemporarilyUnavailableException(SERVICE, e);
        }
        return Optional.of(new AgencyProfile(nationalId, c.cif(), c.fullName(), c.address(), c.mobile()));
    }
}
