package com.sb24.asanzeman.request.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.sb24.asanzeman.request.domain.model.BranchRequestRow;
import com.sb24.asanzeman.request.domain.model.LastInquiry;
import com.sb24.asanzeman.request.domain.model.RequestMilestones;
import com.sb24.asanzeman.request.domain.model.RequestStatus;
import com.sb24.asanzeman.request.domain.model.RequestSummary;
import com.sb24.asanzeman.request.domain.model.RequestType;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.ResourceBundleMessageSource;

class BranchCsvWriterTest {

    private static final RequestMilestones EVERY_MILESTONE = new RequestMilestones(
            Instant.parse("2026-11-21T11:00:00Z"), Instant.parse("2026-11-22T10:00:00Z"),
            Instant.parse("2026-11-23T10:00:00Z"), Instant.parse("2026-11-24T10:00:00Z"), "Incomplete",
            "needs a stamp", LastInquiry.PASSED);

    private static ResourceBundleMessageSource messages() {
        var source = new ResourceBundleMessageSource();
        source.setBasename("messages");
        source.setDefaultEncoding("UTF-8");
        source.setFallbackToSystemLocale(false);
        return source;
    }

    private static BranchRequestRow row(String handling, String number, String reason, String comment,
            RequestMilestones milestones) {
        var summary = new RequestSummary(UUID.randomUUID(), "012300420508300001", RequestType.ISSUANCE,
                RequestStatus.REVOKED, "1000000011", null, "=HYPERLINK(1)", 250_000_000L, "0123", "Valiasr",
                LocalDate.of(2027, 1, 21), Instant.parse("2026-11-21T10:00:00Z"), "Sky Travel", null, milestones);
        return new BranchRequestRow(summary, null, null, handling, reason, comment, number);
    }

    private static String csv(BranchRequestRow... rows) throws Exception {
        var out = new ByteArrayOutputStream();
        try (var writer = new BranchCsvWriter(out, messages())) {
            writer.write(List.of(rows));
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    @Test
    void theHeaderStartsWithTheByteOrderMarkAndHasTheReportColumns() throws Exception {
        assertThat(csv()).startsWith("﻿").contains("شعبه رسیدگی‌کننده")
                .contains("تاریخ و زمان رد درخواست توسط شعبه,علت رد درخواست,توضیحات رد درخواست,"
                        + "تاریخ و زمان تکمیل درخواست توسط مشتری,تاریخ و زمان صدور ضمانت‌نامه,شماره ضمانت‌نامه,"
                        + "تاریخ و زمان ابطال ضمانت‌نامه,")
                .endsWith("آخرین وضعیت استعلام\r\n");
    }

    @Test
    void aRowHasEveryMilestoneTheGuaranteeNumberAndTheRejection() throws Exception {
        String line = csv(row("0456", "GT-001", "Incomplete", "needs, a \"stamp\"", EVERY_MILESTONE)).split("\r\n")[1];

        assertThat(line).isEqualTo("1000000011,,'=HYPERLINK(1),250000000,0123,Valiasr,0456,1405/11/01,"
                + "1405/08/30 13:30:00,1405/09/01 13:30:00,Incomplete,\"needs, a \"\"stamp\"\"\","
                + "1405/08/30 14:30:00,1405/09/02 13:30:00,GT-001,1405/09/03 13:30:00,Sky Travel,صدور ضمانت‌نامه,"
                + "ابطال شده,012300420508300001,,موفق");
    }

    @Test
    void missingValuesAreEmptyCells() throws Exception {
        String line = csv(row(null, null, null, null, RequestMilestones.NONE)).split("\r\n")[1];

        assertThat(line).contains("1405/08/30 13:30:00,,,,,,,,Sky Travel").endsWith("012300420508300001,,");
    }
}
