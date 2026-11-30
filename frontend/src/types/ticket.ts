import type { SeatType } from "../lib/seatLayout";
import type { CancelCause, CancellationOffer } from "./bookings";

// cancelling = a cancellation was accepted and the refund is still being finished
export type BookingStatus = "confirmed" | "used" | "cancelling" | "cancelled";

// GET /api/bookings/:bookingId
export type TicketResponse = {
  booking: {
    id: string;
    reference: string; // short code like "7F3A9C21"
    status: BookingStatus;
    seats: { seatId: string; type: SeatType; price: number }[];
    totalAmount: number; // minor units (cents)
    currency: string;
    usedAt: string | null; // when staff scanned it
    createdAt: string;
    refundAmount: number | null; // only for cancelled bookings
    cancelCause: CancelCause | null;
  };
  showtime: {
    id: string;
    startTime: string; // UTC ISO; format with lib/dates so it shows in the cinema's timezone
    endTime: string;
    language: string;
    format: string;
    status: "scheduled" | "cancelled";
  };
  movie: {
    title: string;
    posterUrl: string;
    certificate: string;
    durationMinutes: number;
  };
  cinema: { name: string; city: string; address: string };
  hall: { name: string };
  // What cancelling would do right now. Null when the booking can't be cancelled at all.
  cancellation: CancellationOffer | null;
  // manualCode is the backup code staff can type, e.g. "K7M2-9QXP".
  ticket: { token: string; qrDataUrl: string; manualCode: string } | null;
};
