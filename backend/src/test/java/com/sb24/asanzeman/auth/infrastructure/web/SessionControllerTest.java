package com.sb24.asanzeman.auth.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.auth.domain.model.Role;
import com.sb24.asanzeman.shared.web.ApiPart;
import org.junit.jupiter.api.Test;

class SessionControllerTest {

    @Test
    void eachPartRefreshesItsOwnUsersOnly() {
        assertThat(SessionController.refreshable(ApiPart.BANK)).containsExactlyInAnyOrder(Role.BRANCH, Role.ADMIN);
        assertThat(SessionController.refreshable(ApiPart.PUBLIC)).containsExactly(Role.AGENCY);
        assertThat(SessionController.refreshable(ApiPart.ALL))
                .containsExactlyInAnyOrder(Role.BRANCH, Role.ADMIN, Role.AGENCY);
    }
}
