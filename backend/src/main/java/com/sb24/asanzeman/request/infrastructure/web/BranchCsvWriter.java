package com.sb24.asanzeman.request.infrastructure.web;

import com.sb24.asanzeman.request.domain.model.BranchRequestRow;
import com.sb24.asanzeman.request.domain.model.RequestMilestones;
import com.sb24.asanzeman.request.domain.model.RequestSummary;
import com.sb24.asanzeman.shared.model.JalaliDate;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.context.MessageSource;

/**
 * The bank's report as CSV (D42, SRS UC-AZS-14 alternative flow 3): the SRS columns, with the branch that handles the
 * request now (4.4) and the guarantee number added. UTF-8 with a byte order mark, written
 * page by page; a cell a spreadsheet could read as a formula is made text ({@link RequestCsvWriter#cell}).
 */
public class BranchCsvWriter implements AutoCloseable {

    static final String[] HEADER = {"کد ملی مشتری", "شماره مشتری", "نام و نام خانوادگی", "مبلغ ضمانت‌نامه (ریال)",
            "کد شعبه", "نام شعبه", "شعبه رسیدگی‌کننده", "تاریخ سررسید ضمانت‌نامه", "تاریخ و زمان ثبت درخواست توسط آژانس",
            "تاریخ و زمان رد درخواست توسط شعبه", "علت رد درخواست", "توضیحات رد درخواست",
            "تاریخ و زمان تکمیل درخواست توسط مشتری", "تاریخ و زمان صدور ضمانت‌نامه", "شماره ضمانت‌نامه",
            "تاریخ و زمان ابطال ضمانت‌نامه", "نام آژانس", "نوع درخواست", "وضعیت درخواست", "کد رهگیری",
            "شماره تلفن همراه مشتری", "آخرین وضعیت استعلام"};

    private final Writer out;
    private final MessageSource messages;

    public BranchCsvWriter(OutputStream stream, MessageSource messages) throws IOException {
        this.out = new OutputStreamWriter(stream, StandardCharsets.UTF_8);
        this.messages = messages;
        out.write('﻿');
        row(List.of(HEADER));
    }

    public void write(List<BranchRequestRow> page) throws IOException {
        for (BranchRequestRow r : page) {
            RequestSummary s = r.summary();
            RequestMilestones m = s.milestones();
            row(List.of(s.customerCode(), blank(s.customerCif()), blank(s.customerName()), Long.toString(s.amount()),
                    s.branchCode(), s.branchName(), blank(r.handlingBranch()),
                    JalaliDate.fromGregorian(s.dueDate()).toSlashed(),
                    RequestSummaryResponse.jalaliDateTime(s.registeredAt()), RequestCsvWriter.at(m.rejectedAt()),
                    blank(r.rejectionReason()), blank(r.rejectionComment()), RequestCsvWriter.at(m.submittedAt()),
                    RequestCsvWriter.at(m.issuedAt()), blank(r.guaranteeNumber()), RequestCsvWriter.at(m.revokedAt()),
                    s.agencyName(), RequestSummaryResponse.label(messages, "type", s.type()),
                    RequestSummaryResponse.label(messages, "status", s.status()), s.trackingCode(),
                    blank(s.customerMobile()), RequestCsvWriter.lastInquiry(s, messages)));
        }
        out.flush();
    }

    private void row(List<String> cells) throws IOException {
        StringBuilder line = new StringBuilder();
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                line.append(',');
            }
            line.append(RequestCsvWriter.cell(cells.get(i)));
        }
        out.write(line.append("\r\n").toString());
    }

    private static String blank(String value) {
        return value == null ? "" : value;
    }

    @Override
    public void close() throws IOException {
        out.flush();
    }
}
