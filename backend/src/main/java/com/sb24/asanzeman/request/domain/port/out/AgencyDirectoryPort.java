package com.sb24.asanzeman.request.domain.port.out;

import com.sb24.asanzeman.request.domain.model.AgencyProfile;
import java.util.Optional;

/** Where the admin looks an agency up by its national ID: Yaghut {@code customerDetailInfo} (D61, SRS UC-AZS-7). */
public interface AgencyDirectoryPort {

    /**
     * @return the agency, or empty when the bank has no customer with this national ID
     * @throws com.sb24.asanzeman.shared.model.TemporarilyUnavailableException when Yaghut cannot answer
     */
    Optional<AgencyProfile> find(String nationalId);
}
