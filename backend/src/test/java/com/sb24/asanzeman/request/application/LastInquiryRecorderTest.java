package com.sb24.asanzeman.request.application;

import static org.mockito.Mockito.verify;

import com.sb24.asanzeman.inquiry.domain.model.InquiryVerdict.Decision;
import com.sb24.asanzeman.inquiry.domain.port.in.InquiryRunFinished;
import com.sb24.asanzeman.request.domain.model.LastInquiry;
import com.sb24.asanzeman.request.domain.port.out.RequestRepositoryPort;
import java.util.UUID;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class LastInquiryRecorderTest {

    @Mock
    RequestRepositoryPort requests;

    @ParameterizedTest
    @CsvSource({"PROCEED, PASSED", "BLOCKED, BLOCKED", "REJECT, REJECTED"})
    void everyRunThatEndsIsRecordedOnItsRequest(Decision decision, LastInquiry expected) {
        UUID request = UUID.randomUUID();

        new LastInquiryRecorder(requests).on(new InquiryRunFinished(request, UUID.randomUUID(), decision, null));

        verify(requests).recordLastInquiry(request, expected);
    }
}
