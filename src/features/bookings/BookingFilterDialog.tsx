"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useText } from "@/src/components/providers";
import type { PastStatusFilter, TimeframeFilter } from "./utils";

const STATUS_OPTIONS: Array<[PastStatusFilter, string, string]> = [
  ["ALL", "All", "सभी"],
  ["COMPLETED", "Completed", "पूर्ण"],
  ["CANCELLED", "Cancelled", "रद्द"],
  ["FAILED", "Failed", "विफल"],
];

const TIMEFRAME_OPTIONS: Array<[TimeframeFilter, string, string]> = [
  ["ALL", "All time", "सभी समय"],
  ["30D", "Last 30 days", "पिछले 30 दिन"],
  ["6M", "Last 6 months", "पिछले 6 महीने"],
];

export function BookingFilterDialog({
  open,
  onOpenChange,
  statusFilter,
  timeframeFilter,
  onApply,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  statusFilter: PastStatusFilter;
  timeframeFilter: TimeframeFilter;
  onApply: (
    nextStatus: PastStatusFilter,
    nextTimeframe: TimeframeFilter,
  ) => void;
}) {
  const t = useText();
  const [draftStatus, setDraftStatus] =
    useState<PastStatusFilter>(statusFilter);
  const [draftTimeframe, setDraftTimeframe] =
    useState<TimeframeFilter>(timeframeFilter);

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraftStatus(statusFilter);
      setDraftTimeframe(timeframeFilter);
    }
    onOpenChange(next);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="rbb-filter-dialog"
          aria-describedby={undefined}
        >
          <div className="rbb-filter-dialog-head">
            <Dialog.Title>
              {t("Filter past bookings", "पिछली बुकिंग फ़िल्टर करें")}
            </Dialog.Title>
            <Dialog.Close
              className="icon-button"
              aria-label={t("Close", "बंद करें")}
            >
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>

          <div className="rbb-filter-dialog-body">
            <div className="rbb-filter-group">
              <h3>{t("Booking status", "बुकिंग स्थिति")}</h3>
              <div
                className="rbb-chip-group"
                role="group"
                aria-label={t("Booking status", "बुकिंग स्थिति")}
              >
                {STATUS_OPTIONS.map(([key, en, hi]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={draftStatus === key}
                    className={
                      draftStatus === key ? "rbb-chip active" : "rbb-chip"
                    }
                    onClick={() => setDraftStatus(key)}
                  >
                    {t(en, hi)}
                  </button>
                ))}
              </div>
            </div>

            <div className="rbb-filter-group">
              <h3>{t("Timeframe", "समय अवधि")}</h3>
              <div
                className="rbb-chip-group"
                role="group"
                aria-label={t("Timeframe", "समय अवधि")}
              >
                {TIMEFRAME_OPTIONS.map(([key, en, hi]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={draftTimeframe === key}
                    className={
                      draftTimeframe === key ? "rbb-chip active" : "rbb-chip"
                    }
                    onClick={() => setDraftTimeframe(key)}
                  >
                    {t(en, hi)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rbb-filter-dialog-foot">
            <button
              type="button"
              className="rbb-btn-outlined"
              onClick={() => {
                setDraftStatus("ALL");
                setDraftTimeframe("ALL");
                onApply("ALL", "ALL");
                onOpenChange(false);
              }}
            >
              {t("Clear all", "सभी साफ़ करें")}
            </button>
            <button
              type="button"
              className="button primary pill-btn rbb-btn-apply"
              onClick={() => {
                onApply(draftStatus, draftTimeframe);
                onOpenChange(false);
              }}
            >
              {t("Apply", "लागू करें")}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
