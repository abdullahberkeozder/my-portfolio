import React from "react";
import { RefreshCw, Send, Webhook } from "lucide-react";
import type { Locale, N8nRoutingStatus } from "@zekalab/shared";
import { StatusChip, ZekaButton, ZekaTooltip, type StatusTone } from "../atoms";

export interface N8nDeliveryChipProps {
  status?: N8nRoutingStatus | null;
  executionId?: string | null;
  dispatchedAt?: string | null;
  lastError?: string | null;
  locale: Locale;
  disabled?: boolean;
  onRetryDispatch?: () => void;
  onSimulateCallback?: () => void;
}

const STATUS_META: Record<
  N8nRoutingStatus,
  { tone: StatusTone; labelTr: string; labelEn: string }
> = {
  local_only: { tone: "neutral", labelTr: "n8n: Yerel HITL", labelEn: "n8n: Local HITL" },
  queued: { tone: "indigo", labelTr: "n8n: Kuyrukta", labelEn: "n8n: Queued" },
  delivered: { tone: "emerald", labelTr: "n8n: İletildi", labelEn: "n8n: Delivered" },
  webhook_failed: { tone: "rose", labelTr: "n8n: Hata", labelEn: "n8n: Failed" },
  approved_n8n: { tone: "emerald", labelTr: "n8n Onaylı", labelEn: "Approved via n8n" },
  rejected_n8n: { tone: "rose", labelTr: "n8n Reddedildi", labelEn: "Rejected via n8n" },
  approved_studio: { tone: "emerald", labelTr: "Stüdyo Onaylı", labelEn: "Approved in Studio" },
  rejected_studio: { tone: "rose", labelTr: "Stüdyo Reddi", labelEn: "Rejected in Studio" },
};

export const N8nDeliveryChip: React.FC<N8nDeliveryChipProps> = ({
  status = "local_only",
  executionId,
  dispatchedAt,
  lastError,
  locale,
  disabled = false,
  onRetryDispatch,
  onSimulateCallback,
}) => {
  const safeStatus: N8nRoutingStatus = status ?? "local_only";
  const meta = STATUS_META[safeStatus] ?? STATUS_META.local_only;
  const tooltipText = [
    executionId ? `exec: ${executionId}` : null,
    dispatchedAt ? `at: ${new Date(dispatchedAt).toLocaleTimeString()}` : null,
    lastError ? `err: ${lastError}` : null,
  ]
    .filter(Boolean)
    .join(" · ") || (locale === "tr" ? "HMAC-SHA256 imzalı n8n zarfı hazır" : "HMAC-SHA256 signed n8n envelope ready");

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <ZekaTooltip title={tooltipText}>
        <span>
          <StatusChip
            tone={meta.tone}
            mono
            icon={<Webhook className="h-3 w-3" />}
            label={locale === "tr" ? meta.labelTr : meta.labelEn}
          />
        </span>
      </ZekaTooltip>

      {safeStatus === "webhook_failed" && onRetryDispatch && (
        <ZekaButton
          tone="secondary"
          disabled={disabled}
          onClick={onRetryDispatch}
          sx={{ minHeight: 22, px: 1, py: 0, fontSize: "0.625rem" }}
        >
          <RefreshCw className="h-3 w-3" />
          {locale === "tr" ? "Tekrar Gönder" : "Re-dispatch"}
        </ZekaButton>
      )}

      {(safeStatus === "local_only" || safeStatus === "delivered") && onSimulateCallback && (
        <ZekaButton
          tone="secondary"
          disabled={disabled}
          onClick={onSimulateCallback}
          sx={{ minHeight: 22, px: 1, py: 0, fontSize: "0.625rem" }}
        >
          <Send className="h-2.5 w-2.5" />
          {locale === "tr" ? "n8n Onay Simüle Et" : "Simulate n8n Approval"}
        </ZekaButton>
      )}
    </div>
  );
};
