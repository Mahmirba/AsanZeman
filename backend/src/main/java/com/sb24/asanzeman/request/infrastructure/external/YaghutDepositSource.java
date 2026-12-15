package com.sb24.asanzeman.request.infrastructure.external;

import com.sb24.asanzeman.integration.yaghut.YaghutClient;
import com.sb24.asanzeman.integration.yaghut.YaghutDeposit;
import com.sb24.asanzeman.integration.yaghut.YaghutException;
import com.sb24.asanzeman.integration.yaghut.YaghutSessionManager;
import com.sb24.asanzeman.request.domain.model.CustomerDeposit;
import com.sb24.asanzeman.request.domain.port.out.DepositSourcePort;
import com.sb24.asanzeman.shared.model.TemporarilyUnavailableException;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Yaghut {@code deposit} for the request's customer number, on the <b>technical account</b> (D72): the customer signs
 * in without Yaghut, so they have no Yaghut session of their own. Read-only; any fault is a technical one.
 */
@Component
public class YaghutDepositSource implements DepositSourcePort {

    private static final String SERVICE = "Yaghut";

    private final YaghutClient client;
    private final YaghutSessionManager sessions;

    public YaghutDepositSource(YaghutClient client, YaghutSessionManager sessions) {
        this.client = client;
        this.sessions = sessions;
    }

    @Override
    public List<CustomerDeposit> deposits(String cif) {
        List<YaghutDeposit> deposits;
        try {
            deposits = sessions.withTechnicalSession(session -> client.deposits(session, cif));
        } catch (YaghutException e) {
            throw new TemporarilyUnavailableException(SERVICE, e);
        }
        return deposits.stream().map(d -> new CustomerDeposit(d.number(), d.group(), d.typeCode(), d.owner(),
                d.signature(), d.status(), d.currency(), d.personality(), d.availableBalance())).toList();
    }
}
