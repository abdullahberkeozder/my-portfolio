package io.github.abdullahberkeozder.finflow.report;

import io.github.abdullahberkeozder.finflow.auth.CustomerPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class ReportController {
    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @GetMapping("/accounts/{accountId}/reports")
    public ReportService.AccountReportDto accountReport(
            @AuthenticationPrincipal CustomerPrincipal principal,
            @PathVariable UUID accountId,
            @RequestParam(defaultValue = "day") String groupBy,
            @RequestParam(defaultValue = "30") int days
    ) {
        return reportService.getAccountReport(principal, accountId, groupBy, days);
    }

    @GetMapping("/reports/system")
    public ReportService.SystemReportDto systemReport(
            @RequestParam(defaultValue = "30") int days
    ) {
        return reportService.getSystemReport(days);
    }
}
