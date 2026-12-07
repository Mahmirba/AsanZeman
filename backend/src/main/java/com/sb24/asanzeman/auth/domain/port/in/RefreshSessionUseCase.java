package com.sb24.asanzeman.auth.domain.port.in;

import com.sb24.asanzeman.auth.domain.model.ClientInfo;
import com.sb24.asanzeman.auth.domain.model.IssuedTokens;
import com.sb24.asanzeman.auth.domain.model.Role;
import java.util.EnumSet;
import java.util.Set;

/** Rotates a refresh token (6, D7): every refresh returns a new pair and invalidates the old token. */
public interface RefreshSessionUseCase {

    /**
     * Refreshes only a session of one of {@code roles}: each part of the API refreshes its own users only (D59).
     *
     * @throws com.sb24.asanzeman.auth.domain.model.InvalidSessionException 401 for an unknown, expired, revoked or
     *         already used token, or one of another role (that token is left as it was); using a used token again
     *         revokes the whole family
     */
    IssuedTokens refresh(String refreshToken, Set<Role> roles, ClientInfo client);

    /** A session of any role. */
    default IssuedTokens refresh(String refreshToken, ClientInfo client) {
        return refresh(refreshToken, EnumSet.allOf(Role.class), client);
    }
}
