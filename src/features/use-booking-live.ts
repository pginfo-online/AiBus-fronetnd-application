"use client";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export const TRANSITIONAL_BOOKING_STATUSES = new Set([
  "HELD",
  "PAYMENT_PENDING",
  "PAYMENT_SUCCESS",
  "BOOKING_REQUESTED",
  "BOOKING_UNKNOWN",
  "CANCELLATION_REQUESTED",
]);

export const TERMINAL_BOOKING_STATUSES = new Set([
  "HOLD_EXPIRED",
  "HOLD_FAILED",
  "CONFIRMED",
  "BOOKING_FAILED",
  "CANCELLED",
  "REFUNDED",
]);

export interface LiveBookingEvent {
  bookingId: string;
  status: string;
  paymentStatus?: string;
  ticketNumber?: string | null;
  pnrNumber?: string | null;
  reason?: string;
  updatedAt?: string;
}

/**
 * Subscribes to server-sent booking status events so post-payment updates
 * arrive instantaneously without requiring a manual page refresh.
 * Always pairs cleanly with adaptive React Query polling as a proxy-safe fallback.
 */
export function useBookingLive(
  bookingId: string | undefined,
  currentStatus: string | undefined,
) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<LiveBookingEvent | null>(null);

  const shouldListen =
    Boolean(bookingId) &&
    Boolean(currentStatus && TRANSITIONAL_BOOKING_STATUSES.has(currentStatus));

  useEffect(() => {
    if (!bookingId || !shouldListen || typeof EventSource === "undefined") {
      return;
    }

    let closed = false;
    const source = new EventSource(`/api/aibus/bookings/${bookingId}/events`, {
      withCredentials: true,
    });

    source.onopen = () => {
      if (!closed) setConnected(true);
    };

    source.addEventListener("status", (evt) => {
      if (closed) return;
      try {
        const payload = JSON.parse(
          (evt as MessageEvent<string>).data,
        ) as LiveBookingEvent;
        if (payload.bookingId !== bookingId || payload.status === currentStatus)
          return;
        setLastEvent(payload);
        void client.invalidateQueries({
          queryKey: ["session", "booking", bookingId],
        });
        if (TERMINAL_BOOKING_STATUSES.has(payload.status)) {
          source.close();
          setConnected(false);
        }
      } catch {
        // Ignore malformed event payloads; polling remains authoritative.
      }
    });

    source.onerror = () => {
      if (!closed) setConnected(false);
      // Browser auto-reconnects SSE; React Query polling covers any gap.
    };

    return () => {
      closed = true;
      source.close();
      setConnected(false);
    };
  }, [bookingId, shouldListen, currentStatus, client]);

  return { connected: shouldListen && connected, lastEvent };
}
