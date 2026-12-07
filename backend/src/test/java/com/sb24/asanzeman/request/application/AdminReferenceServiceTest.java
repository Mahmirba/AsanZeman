package com.sb24.asanzeman.request.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.sb24.asanzeman.auth.domain.port.in.RevokeSessionsUseCase;
import com.sb24.asanzeman.request.domain.model.AdminAgency;
import com.sb24.asanzeman.request.domain.model.AdminItemNotFoundException;
import com.sb24.asanzeman.request.domain.model.AdminReason;
import com.sb24.asanzeman.request.domain.model.AgencyData;
import com.sb24.asanzeman.request.domain.model.AgencyDuplicateException;
import com.sb24.asanzeman.request.domain.model.AgencyNotBankCustomerException;
import com.sb24.asanzeman.request.domain.model.AgencyProfile;
import com.sb24.asanzeman.request.domain.model.InvalidRequestDataException;
import com.sb24.asanzeman.request.domain.model.ReasonData;
import com.sb24.asanzeman.request.domain.port.in.AdminActor;
import com.sb24.asanzeman.request.domain.port.out.AdminReferencePort;
import com.sb24.asanzeman.request.domain.port.out.AgencyDirectoryPort;
import com.sb24.asanzeman.shared.audit.domain.model.AuditEntry;
import com.sb24.asanzeman.shared.audit.domain.port.in.RecordAuditUseCase;
import com.sb24.asanzeman.support.MutableClock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.annotation.Transactional;

@ExtendWith(MockitoExtension.class)
class AdminReferenceServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-23T10:00:00Z");
    private static final AdminActor ADMIN = new AdminActor(UUID.randomUUID(), "root", "10.0.0.9", "Firefox");
    private static final AgencyData AGENCY = new AgencyData("9001", "0042", "Sky Travel", true, "09121234567");
    private static final String NATIONAL_ID = "10101234567";
    private static final AgencyProfile PROFILE = new AgencyProfile(NATIONAL_ID, "9001", "Sky Travel", "Tehran",
            "02188776655");
    private static final ReasonData REASON = new ReasonData("ISSUANCE", "Incomplete", true, 1);

    @Mock
    private AdminReferencePort reference;
    @Mock
    private RecordAuditUseCase audit;
    @Mock
    private RevokeSessionsUseCase sessions;
    @Mock
    private AgencyDirectoryPort directory;

    private AdminReferenceService service;

    @BeforeEach
    void setUp() {
        service = new AdminReferenceService(reference, audit, new MutableClock(NOW), sessions, directory);
    }

    private AuditEntry audited() {
        var entry = ArgumentCaptor.forClass(AuditEntry.class);
        verify(audit).record(entry.capture());
        return entry.getValue();
    }

    @Test
    void listsAreReadStraightFromTheTables() {
        var agencies = List.of(new AdminAgency(UUID.randomUUID(), AGENCY));
        var reasons = List.of(new AdminReason(UUID.randomUUID(), REASON));
        when(reference.agencies()).thenReturn(agencies);
        when(reference.reasons()).thenReturn(reasons);

        assertThat(service.agencies()).isEqualTo(agencies);
        assertThat(service.reasons()).isEqualTo(reasons);
    }

    @Test
    void theLookupAsksYaghutWithTheNationalIdInLatinDigits() {
        when(directory.find(NATIONAL_ID)).thenReturn(Optional.of(PROFILE));

        assertThat(service.lookupAgency(" ۱۰۱۰۱۲۳۴۵۶۷ ")).isEqualTo(PROFILE);
    }

    @Test
    void aNationalIdThatIsNotTenOrElevenDigitsIsRefusedBeforeYaghutIsAsked() {
        for (String bad : new String[] {null, "", "123", "101012345678", "1010123456x"}) {
            assertThatThrownBy(() -> service.lookupAgency(bad)).isInstanceOf(InvalidRequestDataException.class);
        }
        verifyNoInteractions(directory);
    }

    @Test
    void aNationalIdTheBankDoesNotKnowIsNotACustomer() {
        when(directory.find(NATIONAL_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.lookupAgency(NATIONAL_ID)).isInstanceOf(AgencyNotBankCustomerException.class);
        assertThatThrownBy(() -> service.registerAgency(ADMIN, NATIONAL_ID))
                .isInstanceOf(AgencyNotBankCustomerException.class);
        verify(reference, never()).insertAgency(any(), any(), any(), any());
    }

    @Test
    void registersTheAgencyYaghutKnowsWithItsContactNumberUnderTheNextCodeAndAuditsIt() {
        when(directory.find(NATIONAL_ID)).thenReturn(Optional.of(PROFILE));
        when(reference.nextAgencyCode()).thenReturn("0007");

        AdminAgency created = service.registerAgency(ADMIN, NATIONAL_ID);

        // the contact number is Yaghut's mobile, not something the admin types (D63)
        var expected = new AgencyData("9001", "0007", "Sky Travel", true, "02188776655", NATIONAL_ID, "Tehran");
        assertThat(created.data()).isEqualTo(expected);
        assertThat(created).extracting(AdminAgency::createdBy, AdminAgency::createdAt).containsExactly("root", NOW);
        verify(reference).insertAgency(created.id(), expected, "root", NOW);
        assertThat(audited()).extracting(AuditEntry::userId, AuditEntry::userRole, AuditEntry::entityType,
                AuditEntry::entityId, AuditEntry::action, AuditEntry::oldValue, AuditEntry::ipAddress,
                AuditEntry::userAgent).containsExactly(ADMIN.id(), "ADMIN", "AGENCY", created.id(), "CREATE", null,
                "10.0.0.9", "Firefox");
    }

    @Test
    void aTakenAgencyIsRefusedAndNotAudited() {
        when(directory.find(NATIONAL_ID)).thenReturn(Optional.of(PROFILE));
        when(reference.nextAgencyCode()).thenReturn("0007");
        Mockito.doThrow(new AgencyDuplicateException()).when(reference).insertAgency(any(), any(), any(), any());

        assertThatThrownBy(() -> service.registerAgency(ADMIN, NATIONAL_ID))
                .isInstanceOf(AgencyDuplicateException.class);
        verifyNoInteractions(audit);
    }

    @Test
    void anEditKeepsTheCodeAndWhatYaghutSaidIncludingTheContactNumberAndAuditsTheOldAndTheNewValue() {
        UUID id = UUID.randomUUID();
        var before = new AgencyData("9001", "0042", "Old name", true, "02188776655", NATIONAL_ID, "Tehran");
        Instant created = NOW.minusSeconds(3600);
        when(reference.findAgency(id)).thenReturn(Optional.of(new AdminAgency(id, before, "maryam", created)));

        AdminAgency updated = service.updateAgency(ADMIN, id, new AgencyData("9002", "9999", "New name", true,
                "09121234567"));
        assertThat(updated).extracting(AdminAgency::createdBy, AdminAgency::createdAt)
                .containsExactly("maryam", created);

        var after = new AgencyData("9002", "0042", "New name", true, "02188776655", NATIONAL_ID, "Tehran");
        assertThat(updated.data()).isEqualTo(after);
        verify(reference).updateAgency(id, after, "root", NOW);
        assertThat(audited()).extracting(AuditEntry::action, AuditEntry::entityId, AuditEntry::oldValue,
                AuditEntry::newValue).containsExactly("UPDATE", id, before.toString(), after.toString());
    }

    @Test
    void switchingAnAgencyOffEndsItsSessionsButOtherChangesDoNot() {
        UUID id = UUID.randomUUID();
        var on = new AgencyData("9001", "0042", "Sky", true, null);
        var off = new AgencyData("9001", "0042", "Sky", false, null);
        when(reference.findAgency(id)).thenReturn(Optional.of(new AdminAgency(id, on)));

        service.updateAgency(ADMIN, id, new AgencyData("9001", "0042", "Renamed", true, null));
        verifyNoInteractions(sessions);

        service.updateAgency(ADMIN, id, off);
        verify(sessions).revokeAllOf(id);

        when(reference.findAgency(id)).thenReturn(Optional.of(new AdminAgency(id, off)));
        service.updateAgency(ADMIN, id, off); // already off: nothing new to end
        service.updateAgency(ADMIN, id, on); // switched back on: nothing to end
        verify(sessions, Mockito.times(1)).revokeAllOf(id);
    }

    @Test
    void anUnknownAgencyOrReasonIsNotFoundAndNothingChanges() {
        UUID id = UUID.randomUUID();
        when(reference.findAgency(id)).thenReturn(Optional.empty());
        when(reference.findReason(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.updateAgency(ADMIN, id, AGENCY))
                .isInstanceOf(AdminItemNotFoundException.class);
        assertThatThrownBy(() -> service.updateReason(ADMIN, id, REASON))
                .isInstanceOf(AdminItemNotFoundException.class);
        verify(reference, never()).updateAgency(any(), any(), any(), any());
        verify(reference, never()).updateReason(any(), any(), any(), any());
        verifyNoInteractions(audit);
    }

    @Test
    void createsAReasonAndAuditsIt() {
        AdminReason created = service.createReason(ADMIN, REASON);

        assertThat(created).extracting(AdminReason::createdBy, AdminReason::createdAt).containsExactly("root", NOW);
        verify(reference).insertReason(created.id(), REASON, "root", NOW);
        assertThat(audited()).extracting(AuditEntry::entityType, AuditEntry::action, AuditEntry::newValue)
                .containsExactly("REJECTION_REASON", "CREATE", REASON.toString());
    }

    @Test
    void updatesAReasonAndAuditsTheOldAndTheNewValue() {
        UUID id = UUID.randomUUID();
        var before = new ReasonData("ISSUANCE", "Old", true, 1);
        Instant created = NOW.minusSeconds(3600);
        when(reference.findReason(id)).thenReturn(Optional.of(new AdminReason(id, before, "maryam", created)));
        var off = new ReasonData("ISSUANCE", "Old", false, 1);

        AdminReason updated = service.updateReason(ADMIN, id, off);

        assertThat(updated).extracting(AdminReason::createdBy, AdminReason::createdAt)
                .containsExactly("maryam", created);
        verify(reference).updateReason(id, off, "root", NOW);
        assertThat(audited()).extracting(AuditEntry::action, AuditEntry::oldValue, AuditEntry::newValue)
                .containsExactly("UPDATE", before.toString(), off.toString());
    }

    @Test
    void theWholeActionIsOneTransaction() {
        assertThat(AdminReferenceService.class.getAnnotation(Transactional.class)).isNotNull();
    }
}
