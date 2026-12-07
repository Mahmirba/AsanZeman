package com.sb24.asanzeman.request.application;

import com.sb24.asanzeman.auth.domain.port.in.RevokeSessionsUseCase;
import com.sb24.asanzeman.request.domain.model.AdminAgency;
import com.sb24.asanzeman.request.domain.model.AdminItemNotFoundException;
import com.sb24.asanzeman.request.domain.model.AdminReason;
import com.sb24.asanzeman.request.domain.model.AgencyData;
import com.sb24.asanzeman.request.domain.model.AgencyNotBankCustomerException;
import com.sb24.asanzeman.request.domain.model.AgencyProfile;
import com.sb24.asanzeman.request.domain.model.InvalidRequestDataException;
import com.sb24.asanzeman.request.domain.model.ReasonData;
import com.sb24.asanzeman.request.domain.port.in.AdminActor;
import com.sb24.asanzeman.request.domain.port.in.AdminReferenceUseCase;
import com.sb24.asanzeman.request.domain.port.out.AdminReferencePort;
import com.sb24.asanzeman.request.domain.port.out.AgencyDirectoryPort;
import com.sb24.asanzeman.shared.audit.domain.model.AuditEntry;
import com.sb24.asanzeman.shared.audit.domain.port.in.RecordAuditUseCase;
import com.sb24.asanzeman.shared.model.NationalCode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Agencies and rejection reasons for the admin. Each change and its audit entry are one transaction. Switching an agency off also ends its sessions. The tables are
 * small and read straight from the database, so a change is seen by every instance at once and no cache needs clearing.
 */
@Service
@Transactional
public class AdminReferenceService implements AdminReferenceUseCase {

    static final String AGENCY = "AGENCY";
    static final String REASON = "REJECTION_REASON";
    private static final Pattern NATIONAL_ID = Pattern.compile("[0-9]{10,11}");

    private final AdminReferencePort reference;
    private final RecordAuditUseCase audit;
    private final Clock clock;
    private final RevokeSessionsUseCase sessions;
    private final AgencyDirectoryPort directory;

    public AdminReferenceService(AdminReferencePort reference, RecordAuditUseCase audit, Clock clock,
            RevokeSessionsUseCase sessions, AgencyDirectoryPort directory) {
        this.sessions = sessions;
        this.directory = directory;
        this.reference = reference;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public List<AdminAgency> agencies() {
        return reference.agencies();
    }

    @Override
    @Transactional(readOnly = true)
    public AgencyProfile lookupAgency(String nationalId) {
        String id = NationalCode.normalise(nationalId);
        if (!NATIONAL_ID.matcher(id).matches()) {
            throw new InvalidRequestDataException("the national ID is 10 or 11 digits");
        }
        return directory.find(id).orElseThrow(AgencyNotBankCustomerException::new);
    }

    @Override
    public AdminAgency registerAgency(AdminActor actor, String nationalId, String mobile) {
        AgencyProfile profile = lookupAgency(nationalId);
        AgencyData data = AgencyData.of(profile, reference.nextAgencyCode(), mobile);
        UUID id = UUID.randomUUID();
        Instant now = clock.instant();
        reference.insertAgency(id, data, actor.name(), now);
        record(actor, AGENCY, id, "CREATE", null, data.toString());
        return new AdminAgency(id, data, actor.name(), now);
    }

    @Override
    public AdminAgency updateAgency(AdminActor actor, UUID id, AgencyData edit) {
        AdminAgency before = reference.findAgency(id).orElseThrow(AdminItemNotFoundException::new);
        AgencyData was = before.data();
        // the code is the system's (D61), and the national ID, address and phone are Yaghut's: an edit keeps them
        AgencyData after = new AgencyData(edit.cif(), was.code(), edit.name(), edit.active(), edit.mobile(),
                was.nationalId(), was.address(), was.phone());
        reference.updateAgency(id, after, actor.name(), clock.instant());
        record(actor, AGENCY, id, "UPDATE", was.toString(), after.toString());
        if (was.active() && !after.active()) {
            // a switched-off agency is logged out of every session at once, not after its 8-hour refresh tokens
            sessions.revokeAllOf(id);
        }
        return new AdminAgency(id, after, before.createdBy(), before.createdAt());
    }

    @Override
    @Transactional(readOnly = true)
    public List<AdminReason> reasons() {
        return reference.reasons();
    }

    @Override
    public AdminReason createReason(AdminActor actor, ReasonData data) {
        UUID id = UUID.randomUUID();
        Instant now = clock.instant();
        reference.insertReason(id, data, actor.name(), now);
        record(actor, REASON, id, "CREATE", null, data.toString());
        return new AdminReason(id, data, actor.name(), now);
    }

    @Override
    public AdminReason updateReason(AdminActor actor, UUID id, ReasonData data) {
        AdminReason before = reference.findReason(id).orElseThrow(AdminItemNotFoundException::new);
        reference.updateReason(id, data, actor.name(), clock.instant());
        record(actor, REASON, id, "UPDATE", before.data().toString(), data.toString());
        return new AdminReason(id, data, before.createdBy(), before.createdAt());
    }

    private void record(AdminActor actor, String entity, UUID id, String action, String from, String to) {
        audit.record(new AuditEntry(actor.id(), actor.name(), "ADMIN", entity, id, action, from, to, null,
                actor.clientIp(), actor.userAgent(), null));
    }
}
