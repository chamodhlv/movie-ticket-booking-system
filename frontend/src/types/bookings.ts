import type { BookingStatus } from "./ticket";

// What cancelling would do RIGHT NOW (decided by the server, so the rule lives in one place).
export type CancellationOffer = {
  allowed: boolean; // can the customer still cancel?
  refundPercent: number;
  refundAmount: number; // minor units (cents)
  closesAt: string; // UTC ISO: the last moment a cancellation is accepted
};

export type CancelCause = "customer" | "showing_cancelled";

// One row of "My bookings".  GET /api/bookings
export type BookingListItem = {
  id: string;
  reference: string;
  status: BookingStatus;
  tab: "upcoming" | "past" | "cancelled";
  movie: { title: string; posterUrl: string };
  cinema: { name: string; city: string };
  hallName: string;
  format: string;
  language: string;
  startTime: string; // UTC ISO
  endTime: string;
  seats: string[];
  totalAmount: number; // minor units
  currency: string;
  refundAmount: number | null; // set once a cancellation started
  cancelCause: CancelCause | null;
  cancellation: CancellationOffer | null; // only on upcoming bookings
};

export type MyBookings = {
  upcoming: BookingListItem[];
  past: BookingListItem[];
  cancelled: BookingListItem[];
};

// POST /api/bookings/:id/cancel
//   cancelled  = refund requested and seats freed
//   cancelling = accepted, but Stripe or the database hiccuped: it finishes in the background
export type CancelResult = {
  status: "cancelled" | "cancelling";
  refundAmount: number;
};
