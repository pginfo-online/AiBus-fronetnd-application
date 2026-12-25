"use client";
import { useEffect, useRef, useState } from "react";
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
 * arrive instantaneously without tearing down the stream across transitional states.
 * Pairs with visibility/online resume listeners and adaptive React Query polling.
 */
export function useBookingLive(
  bookingId: string | undefined,
  currentStatus: string | undefined,
) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<LiveBookingEvent | null>(null);
  const statusRef = useRef(currentStatus);

  useEffect(() => {
    statusRef.current = currentStatus;
  }, [currentStatus]);

  const shouldListen =
    Boolean(bookingId) &&
    Boolean(currentStatus && TRANSITIONAL_BOOKING_STATUSES.has(currentStatus));

  useEffect(() => {
    if (!bookingId || !shouldListen) {
      return;
    }

    const syncNow = () => {
      if (document.visibilityState === "hidden") return;
      void client.invalidateQueries({
        queryKey: ["session", "booking", bookingId],
      });
    };

    window.addEventListener("online", syncNow);
    document.addEventListener("visibilitychange", syncNow);

    if (typeof EventSource === "undefined") {
      return () => {
        window.removeEventListener("online", syncNow);
        document.removeEventListener("visibilitychange", syncNow);
      };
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
        if (payload.bookingId !== bookingId) return;
        if (payload.status !== statusRef.current || payload.pnrNumber) {
          setLastEvent(payload);
          void client.invalidateQueries({
            queryKey: ["session", "booking", bookingId],
          });
          void client.invalidateQueries({
            queryKey: ["session", "bookings"],
          });
        }
        if (TERMINAL_BOOKING_STATUSES.has(payload.status)) {
          void client.invalidateQueries({
            queryKey: ["session", "profile"],
          });
          source.close();
          setConnected(false);
        }
      } catch {
        // Ignore malformed event payloads; polling remains authoritative.
      }
    });

    source.onerror = () => {
      if (!closed) setConnected(false);
    };

    return () => {
      closed = true;
      source.close();
      setConnected(false);
      window.removeEventListener("online", syncNow);
      document.removeEventListener("visibilitychange", syncNow);
    };
  }, [bookingId, shouldListen, client]);

  return { connected: shouldListen && connected, lastEvent };
}
