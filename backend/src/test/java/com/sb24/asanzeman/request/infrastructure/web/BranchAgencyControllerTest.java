package com.sb24.asanzeman.request.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sb24.asanzeman.request.domain.model.AdminAgency;
import com.sb24.asanzeman.request.domain.model.AgencyData;
import com.sb24.asanzeman.request.domain.port.in.AdminReferenceUseCase;
import com.sb24.asanzeman.shared.web.BankApi;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class BranchAgencyControllerTest {

    @Test
    void listsCodeAndNameOfEveryAgencySwitchedOffOnesToo() throws Exception {
        var reference = mock(AdminReferenceUseCase.class);
        when(reference.agencies()).thenReturn(List.of(
                new AdminAgency(UUID.randomUUID(), new AgencyData("9001", "0042", "Sky Travel", true, null)),
                new AdminAgency(UUID.randomUUID(), new AgencyData("9002", "0050", "Old Tours", false, "09121234567"))));
        var mvc = MockMvcBuilders.standaloneSetup(new BranchAgencyController(reference)).build();

        mvc.perform(get("/api/branch/agencies")).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].code").value("0042")).andExpect(jsonPath("$[0].name").value("Sky Travel"))
                .andExpect(jsonPath("$[1].code").value("0050")).andExpect(jsonPath("$[1].cif").doesNotExist())
                .andExpect(jsonPath("$[1].mobile").doesNotExist());
    }

    @Test
    void branchAndAdminUsersOnTheBankPart() {
        assertThat(BranchAgencyController.class.getAnnotation(PreAuthorize.class).value())
                .isEqualTo("hasAnyRole('BRANCH','ADMIN')");
        assertThat(BranchAgencyController.class.isAnnotationPresent(BankApi.class)).isTrue();
    }
}
