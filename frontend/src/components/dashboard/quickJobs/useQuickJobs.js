import { useCallback, useEffect, useMemo, useState } from "react";
import * as bookingService from "../../../services/bookingService";
import { useSocket } from "../../../context/SocketContext";
import { SOCKET_EVENTS } from "../../../constants/socketEvents";
import { isOfferOpen, isQuickJob } from "./quickJob";

/**
 * The worker's quick jobs, plus the one currently ringing. A `booking:new`
 * socket event flagged quickJob starts the ring. The list is reloaded from
 * the server, which stays the source of truth for status.
 */
export function useQuickJobs() {
  const { socket } = useSocket();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [ringing, setRinging] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const { bookings: list } = await bookingService.listAssignedBookings();
      setBookings(list.filter(isQuickJob));
      setError("");
    } catch (err) {
      setError(err?.response?.data?.message || "Could not load quick jobs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!socket) return undefined;
    const onNew = (payload) => {
      if (!payload?.quickJob) return;
      // Don't replace a ring that is already showing; the list still refreshes.
      setRinging((current) => current ?? { ...payload, receivedAt: Date.now() });
      refresh();
    };
    socket.on(SOCKET_EVENTS.BOOKING_NEW, onNew);
    return () => socket.off(SOCKET_EVENTS.BOOKING_NEW, onNew);
  }, [socket, refresh]);

  const dismissRinging = useCallback(() => setRinging(null), []);

  // These throw on failure (e.g. the offer expired); the caller shows the message.
  const accept = useCallback(
    async (id) => {
      await bookingService.acceptBooking(id);
      setRinging(null);
      await refresh();
    },
    [refresh]
  );

  const decline = useCallback(
    async (id) => {
      await bookingService.rejectBooking(id);
      setRinging(null);
      await refresh();
    },
    [refresh]
  );

  const pendingCount = useMemo(() => bookings.filter((b) => isOfferOpen(b)).length, [bookings]);

  return { bookings, loading, error, ringing, dismissRinging, accept, decline, refresh, pendingCount };
}
