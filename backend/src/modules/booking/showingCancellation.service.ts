import { Types } from "mongoose";
import { logger } from "../../config/logger";
import { enqueueCancellation } from "../../queues/emailQueue";
import { HttpError } from "../../utils/httpError";
import { Showtime } from "../catalog/showtime.model";
import { Booking } from "./booking.model";
import { beginCancellation } from "./cancellation.service";

// =====================================================================================
// THE CINEMA CANCELS A WHOLE SHOWING. Everyone who paid gets 100% back, whatever the refund
// policy says (it is the cinema's fault, not theirs).
//
//   1. Flip the SHOWING to "cancelled", atomically. From this instant nobody can hold seats or
//      start a checkout for it (those already refuse cancelled showings), and a payment that
//      completes late is refunded by fulfillment.ts.
//   2. Start a cancellation for every paid booking (the same confirmed -> cancelling state
//      machine as a customer's cancel, see cancellation.service.ts), and queue one background job
//      per booking to finish it: refund, free seats, e-mail. A show with 300 bookings does not
//      make the admin wait for 300 Stripe calls; the admin gets an answer at once and the worker
//      gets through the jobs on its own, retrying any that fail.
//
// Every step is repeatable, so calling this again on the same showing is harmless: it just picks
// up whatever was missed (that is also what the sweeper does).
// =====================================================================================

// Starts the cancellation of every still-paid booking of a CANCELLED showing.
// "used" tickets are included: if the cinema calls the show off after doors opened, people who were
// already scanned in deserve their money back too. Returns how many it started.
export async function startShowingRefunds(
  showtimeId: Types.ObjectId,
): Promise<number> {
  let started = 0;
  // A loop of batches, so a huge show never loads thousands of bookings at once. It always ends:
  // every booking we touch leaves the "confirmed/used" group (beginCancellation moves it to
  // "cancelling"), so the next query no longer returns it. The cap is a seat belt against a bug.
  for (let round = 0; round < 100; round++) {
    const batch = await Booking.find({
      showtime: showtimeId,
      status: { $in: ["confirmed", "used"] },
    })
      .select("_id totalAmount")
      .limit(200)
      .lean();
    if (batch.length === 0) break;

    for (const b of batch) {
      // Atomic: if this booking was just cancelled by its owner, or another process got here
      // first, this returns false and we simply skip it.
      const won = await beginCancellation(
        b._id,
        "showing_cancelled",
        b.totalAmount,
      );
      if (!won) continue;
      started++;
      try {
        await enqueueCancellation(b._id.toString());
      } catch (err) {
        // Not fatal: the booking is already "cancelling", and the sweeper re-queues anything
        // stuck in that state after 5 minutes.
        logger.error(
          { err, bookingId: b._id.toString() },
          "Could not queue the refund job",
        );
      }
    }
  }
  return started;
}

export async function cancelShowing(
  showtimeId: Types.ObjectId,
  adminId: string,
) {
  const showtime = await Showtime.findById(showtimeId).lean();
  if (!showtime) throw new HttpError(404, "Showtime not found");

  const alreadyCancelled = showtime.status === "cancelled";
  if (!alreadyCancelled) {
    if (showtime.startTime.getTime() <= Date.now())
      throw new HttpError(
        409,
        "This showing has already started, so it can't be cancelled",
      );
    // Atomic flip. If another admin cancelled it a split second ago this matches nothing, and
    // that is fine: we carry on and make sure all its bookings are being refunded.
    await Showtime.updateOne(
      { _id: showtimeId, status: "scheduled" },
      { $set: { status: "cancelled", cancelledAt: new Date() } },
    );
  }

  const refundsStarted = await startShowingRefunds(showtimeId);
  logger.warn(
    {
      by: adminId,
      showtimeId: showtimeId.toString(),
      refundsStarted,
      alreadyCancelled,
    },
    "Showing cancelled",
  );
  return {
    showtime: { id: showtimeId.toString(), status: "cancelled" as const },
    alreadyCancelled,
    refundsStarted,
  };
}

// The safety net, run by the scheduled "sweep" job. It catches a booking that slipped in during
// the split second of the cancel itself: a payment that was being turned into a booking exactly
// then. Only recently cancelled showings are checked, so the work stays small.
export async function sweepCancelledShowings(): Promise<number> {
  const cancelled = await Showtime.find({
    status: "cancelled",
    cancelledAt: { $gte: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
  })
    .select("_id")
    .lean();

  let started = 0;
  for (const s of cancelled) started += await startShowingRefunds(s._id);
  if (started > 0)
    logger.warn({ started }, "Sweeper started refunds on cancelled showings");
  return started;
}
