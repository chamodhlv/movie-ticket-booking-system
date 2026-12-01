import { Schema, model } from "mongoose";
import { SEAT_TYPES } from "../catalog/catalog.constants";

// One purchase. It is written ONLY when payment has succeeded (Part 9), so a Booking
// always means "this person paid for these seats".
//
// The seats are COPIED into the booking (id, type and the price paid) instead of only
// pointing at the hall. Reason: admins can later change prices or layouts, but a ticket
// someone already paid for must never change.
export const bookingSeatSchema = new Schema(
  {
    seatId: { type: String, required: true }, // "A5"
    type: { type: String, enum: [...SEAT_TYPES], required: true },
    price: { type: Number, required: true, min: 0 }, // minor units (cents) paid for this seat
  },
  { _id: false },
);

const bookingSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    showtime: { type: Schema.Types.ObjectId, ref: "Showtime", required: true },
    seats: { type: [bookingSeatSchema], required: true },
    totalAmount: { type: Number, required: true, min: 0 }, // minor units, sum of seat prices
    currency: { type: String, required: true }, // "LKR"
    // The Stripe PaymentIntent that paid for this booking. It is how the webhook recognises
    // "I already processed this payment" (see the unique index below). It is optional only
    // because the dev helper `seed:booked` creates bookings without a real payment.
    paymentIntentId: { type: String },
    // confirmed = paid and not yet scanned at the door
    // used      = scanned by staff (the ticket can't be used a second time)
    // cancelling = a cancellation has started: the ticket is already dead, but the refund and the
    //              freeing of the seats are still being finished (see cancellation.service.ts)
    // cancelled  = cancellation finished: refund requested, seats freed
    status: {
      type: String,
      enum: ["confirmed", "cancelling", "cancelled", "used"],
      default: "confirmed",
    },
    // ---- Cancellation details (Part 11) ----
    cancelCause: { type: String, enum: ["customer", "showing_cancelled"] },
    cancelledAt: { type: Date },
    refundAmount: { type: Number, min: 0 }, // minor units; decided when the cancellation STARTS
    refundId: { type: String }, // Stripe's refund id ("re_...") once the refund was created
    refundStatus: { type: String }, // Stripe's status for it: "succeeded", "pending", ...
    cancellationEmailSentAt: { type: Date },
    // The short code ("K7M2-9QXP") printed under the QR code. If a camera can't read the QR, staff
    // type this instead. unique = no two bookings share one; sparse = old bookings that were made
    // before this field existed (no value at all) don't count as duplicates of each other.
    manualCode: { type: String, unique: true, sparse: true },
    // Set by the staff scanner (Part 10) at the moment the ticket is accepted.
    usedAt: { type: Date },
    usedBy: { type: Schema.Types.ObjectId, ref: "User" }, // which staff member scanned it
    // Set by the e-mail worker once the ticket e-mail was really sent, so a retried job can't
    // send the customer a second copy.
    ticketEmailSentAt: { type: Date },
  },
  { timestamps: true },
);

bookingSchema.index({ user: 1, createdAt: -1 }); // "my bookings", newest first
bookingSchema.index({ showtime: 1 }); // "all bookings of this show"
// One booking per payment, enforced by the database. If Stripe delivers the same webhook twice
// (it does that on purpose when it doesn't get an answer in time), the second insert is rejected
// instead of creating a second booking. "partial" = only applies to bookings that HAVE a payment id.

// Analytics (Part 12) always starts with "bookings made / cancelled between two dates". Without
// these two indexes MongoDB would read EVERY booking ever made to answer each report.
bookingSchema.index({ createdAt: 1 });
bookingSchema.index(
  { cancelledAt: 1 },
  { partialFilterExpression: { cancelledAt: { $type: "date" } } },
);
// "Bookings in status X, oldest change first": used by the refund sweeper and by the
// "refunds in progress" number. Cheap, because almost no booking is ever "cancelling".
bookingSchema.index({ status: 1, updatedAt: 1 });
bookingSchema.index(
  { paymentIntentId: 1 },
  {
    unique: true,
    partialFilterExpression: { paymentIntentId: { $type: "string" } },
  },
);

export const Booking = model("Booking", bookingSchema);
