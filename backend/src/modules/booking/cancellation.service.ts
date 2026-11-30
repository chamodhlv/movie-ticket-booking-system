import { DateTime } from "luxon";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { stripe } from "../../config/stripe";
import {
  enqueueCancellation,
  enqueueCancellationEmail,
} from "../../queues/emailQueue";
import { emitSeatsReleased } from "../../realtime/socket";
import { HttpError } from "../../utils/httpError";
import { Showtime } from "../catalog/showtime.model";
import { BookedSeat } from "./bookedSeat.model";
import { Booking } from "./booking.model";
import {
  cancellationClosesHoursBefore,
  cancellationOffer,
} from "./cancellationPolicy";

// =====================================================================================
// HOW A CANCELLATION WORKS (read this first)
//
// Money + seats + a ticket must never end up half-changed. So a cancellation is a short
// STATE MACHINE, and every step after the first is safe to repeat:
//
//   confirmed  --(1. beginCancellation)-->  cancelling  --(2. finishCancellation)-->  cancelled
//
//  1. ONE atomic database update flips confirmed -> cancelling. From this instant the ticket is
//     dead (the scanner only admits "confirmed" tickets) and nobody can start a second
//     cancellation. The refund amount is decided and written here, once.
//  2. finishCancellation does the rest, each part repeatable:
//        a. ask Stripe for the refund (with an idempotency key: asking twice = one refund)
//        b. delete the BookedSeat rows (deleting twice is harmless), so the seats can be sold again
//        c. flip cancelling -> cancelled
//     If the server dies, or Stripe is down, in the middle of this, the booking simply stays
//     "cancelling" and a retry job runs finishCancellation again from the top. Nothing is lost
//     and nothing is done twice. That is why we need no database transaction here.
// =====================================================================================

type Cause = "customer" | "showing_cancelled";

// Step 1. Returns true if WE moved it to "cancelling" (we won), false if it wasn't "confirmed"
// any more (already used, already cancelling, ...). `userId` restricts it to the owner's booking.
export async function beginCancellation(
  bookingId: Types.ObjectId,
  cause: Cause,
  refundAmount: number,
  userId?: string,
): Promise<boolean> {
  const result = await Booking.updateOne(
    // The filter IS the safety: this only matches while the booking is still in an allowed
    // state. Two simultaneous clicks, or a cancel racing the door scanner: exactly one matches.
    // A customer can only cancel a "confirmed" ticket. When the CINEMA cancels the showing, a
    // ticket that was already scanned in ("used") is refunded too.
    {
      _id: bookingId,
      status:
        cause === "showing_cancelled"
          ? { $in: ["confirmed", "used"] }
          : "confirmed",
      ...(userId ? { user: userId } : {}),
    },
    { $set: { status: "cancelling", cancelCause: cause, refundAmount } },
  );
  return result.matchedCount === 1;
}

// Stripe answers "charge_already_refunded" when the money was ALREADY returned. That can happen if
// an earlier attempt succeeded but we crashed before saving it, and Stripe's 24-hour memory of
// our idempotency key has expired. It is not a failure: we just find that refund and record it.
const isAlreadyRefunded = (err: unknown) =>
  (err as { code?: string })?.code === "charge_already_refunded";

// Step 2. Safe to call any number of times, from the request, the retry job or the sweeper.
export async function finishCancellation(
  bookingId: Types.ObjectId,
): Promise<"cancelled" | "already_done" | "not_found"> {
  const booking = await Booking.findById(bookingId).lean();
  if (!booking) return "not_found";
  if (booking.status !== "cancelling" && booking.status !== "cancelled") {
    // A guard against a bug elsewhere: never refund a booking that nobody cancelled.
    throw new Error(
      `Booking ${bookingId} is "${booking.status}", not being cancelled`,
    );
  }
  const id = bookingId.toString();

  // ---- a. the refund ----
  const amount = booking.refundAmount ?? 0;
  if (amount > 0 && !booking.refundId) {
    if (!booking.paymentIntentId) {
      // Only dev-seeded bookings have no payment. Nothing was paid, so there is nothing to give back.
      logger.warn(
        { bookingId: id },
        "Booking has no payment to refund, skipping the refund",
      );
    } else {
      let refund;
      try {
        refund = await stripe.refunds.create(
          {
            payment_intent: booking.paymentIntentId,
            amount, // our amounts are in cents, exactly what Stripe wants
            reason: "requested_by_customer",
            metadata: { bookingId: id, cause: booking.cancelCause ?? "" },
          },
          // The same key for the same booking, always: a retry returns the SAME refund
          // instead of paying the customer twice.
          { idempotencyKey: `booking-cancel-${id}` },
        );
      } catch (err) {
        if (!isAlreadyRefunded(err)) throw err; // anything else: let the retry job try again
        const list = await stripe.refunds.list({
          payment_intent: booking.paymentIntentId,
          limit: 1,
        });
        refund = list.data[0];
        if (!refund) throw err;
      }
      await Booking.updateOne(
        { _id: bookingId },
        {
          $set: {
            refundId: refund.id,
            refundStatus: refund.status ?? "unknown",
          },
        },
      );
      // "failed" / "canceled" means the money did NOT go back. A person has to look at it.
      if (refund.status === "failed" || refund.status === "canceled")
        logger.error(
          { bookingId: id, refundId: refund.id },
          "Stripe refund did not succeed",
        );
    }
  }

  // ---- b. free the seats ----
  const seatIds = booking.seats.map((s) => s.seatId);
  await BookedSeat.deleteMany({ booking: bookingId });

  // ---- c. done ----
  const flipped = await Booking.updateOne(
    { _id: bookingId, status: "cancelling" },
    { $set: { status: "cancelled", cancelledAt: new Date() } },
  );

  // Tell everyone looking at this seat map that the seats are free again.
  emitSeatsReleased(booking.showtime.toString(), seatIds);

  // Now (and only now) tell the customer. The job id makes a repeat harmless. If we die right
  // before this line, cancellationSweeper.ts notices the missing e-mail and queues it.
  try {
    await enqueueCancellationEmail(id);
  } catch (err) {
    logger.error(
      { err, bookingId: id },
      "Could not queue the cancellation e-mail",
    );
  }

  logger.info({ bookingId: id, refunded: amount }, "Booking cancelled");
  return flipped.matchedCount === 1 ? "cancelled" : "already_done";
}

// ---- What the "Cancel booking" button calls ----
export async function requestCustomerCancellation(
  bookingId: Types.ObjectId,
  userId: string,
) {
  const booking = await Booking.findById(bookingId).lean();
  // A booking that is not yours looks exactly like one that doesn't exist.
  if (!booking || booking.user.toString() !== userId)
    throw new HttpError(404, "Booking not found");

  const showtime = await Showtime.findById(booking.showtime).lean();
  if (!showtime) throw new Error(`Booking ${bookingId} has no showtime`);

  // Say something specific when it isn't cancellable.
  const refuse = (status: string): never => {
    if (status === "used")
      throw new HttpError(409, "This ticket has already been used");
    throw new HttpError(409, "This booking is already cancelled");
  };
  if (booking.status !== "confirmed") refuse(booking.status);

  const offer = cancellationOffer(booking.totalAmount, showtime.startTime);
  if (!offer.allowed) {
    const when = DateTime.fromJSDate(offer.closesAt)
      .setZone(env.APP_TIMEZONE)
      .toFormat("ccc d LLL, h:mm a");
    throw new HttpError(
      409,
      `Cancellations closed at ${when} (${cancellationClosesHoursBefore()} hours before the show)`,
    );
  }

  if (
    !(await beginCancellation(
      bookingId,
      "customer",
      offer.refundAmount,
      userId,
    ))
  ) {
    // Lost a race (double click, or the door scanner got there first). Re-read to explain why.
    const fresh = await Booking.findById(bookingId).select("status").lean();
    return refuse(fresh?.status ?? "cancelled");
  }

  try {
    await finishCancellation(bookingId);
    return { status: "cancelled" as const, refundAmount: offer.refundAmount };
  } catch (err) {
    // Stripe or the database hiccuped. The ticket is already dead and the customer's click was
    // accepted; the retry job finishes the work in the background.
    logger.error(
      { err, bookingId: bookingId.toString() },
      "Cancellation not finished, retrying in the background",
    );
    await enqueueCancellation(bookingId.toString()).catch((e) =>
      logger.error(
        { e },
        "Could not queue the cancellation retry (the sweeper will)",
      ),
    );
    return { status: "cancelling" as const, refundAmount: offer.refundAmount };
  }
}
