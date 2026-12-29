package com.sb24.asanzeman.auth.domain.port.out;

import com.sb24.asanzeman.auth.domain.model.YaghutAccount;

/**
 * Logs an agency in at Yaghut ({@code loginStatic}, 5.4) with its own credentials. Customers never log in this way:
 * they use an SMS code.
 */
public interface YaghutAuthenticatorPort {

    /**
     * @throws com.sb24.asanzeman.auth.domain.model.InvalidYaghutCredentialsException wrong user name or password
     * @throws com.sb24.asanzeman.auth.domain.model.SuspectedCustomerException        Yaghut refuses this user
     * @throws com.sb24.asanzeman.auth.domain.model.YaghutAccessDeniedException       the service is not active for them
     * @throws com.sb24.asanzeman.shared.model.TemporarilyUnavailableException        any technical failure
     */
    YaghutAccount login(String username, String password);
}
