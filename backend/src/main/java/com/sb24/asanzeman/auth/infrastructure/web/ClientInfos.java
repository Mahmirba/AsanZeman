package com.sb24.asanzeman.auth.infrastructure.web;

import com.sb24.asanzeman.auth.domain.model.ClientInfo;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;

/** The caller's address and browser, for the audit log of the sign-in controllers. */
final class ClientInfos {

    private ClientInfos() {
    }

    static ClientInfo of(HttpServletRequest request) {
        return new ClientInfo(request.getRemoteAddr(), request.getHeader(HttpHeaders.USER_AGENT));
    }
}
