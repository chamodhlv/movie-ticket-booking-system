import { logger } from "../../config/logger";
import {
  cancelEmailJobId,
  cancelJobId,
  emailQueue,
  enqueueCancellation,
  enqueueCancellationEmail,
} from "../../queues/emailQueue";
import { Booking } from "./booking.model";

// A cancellation that is "cancelling" for more than this long has lost its retry job (Redis was
// down when we tried to queue it, or the job failed for good). The customer's money is waiting.
const STUCK_AFTER_MS = 5 * 60 * 1000;
const GIVE_UP_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const BATCH_SIZE = 50;

// Runs from the scheduled "sweep" job. Unlike the ticket e-mail sweeper, this one DOES re-run jobs
// that failed for good: refunding is always safe to retry (Stripe idempotency key) and a customer
// is waiting for money, so trying again every 5 minutes is the right thing.
export async function sweepStuckCancellations(): Promise<number> {
  const now = Date.now();
  const stuck = await Booking.find({
    status: "cancelling",
    updatedAt: {
      $gte: new Date(now - GIVE_UP_AFTER_MS),
      $lte: new Date(now - STUCK_AFTER_MS),
    },
  })
    .select("_id")
    .sort({ updatedAt: 1 })
    .limit(BATCH_SIZE)
    .lean();

  let queued = 0;
  for (const { _id } of stuck) {
    const id = _id.toString();
    const job = await emailQueue.getJob(cancelJobId(id));
    if (job) {
      const state = await job.getState();
      // Being worked on or waiting to retry: leave it alone.
      if (state !== "failed" && state !== "completed") continue;
      await job.remove(); // a dead job blocks re-adding the same id, so clear it first
    }
    await enqueueCancellation(id);
    queued++;
  }
  if (queued > 0)
    logger.warn({ queued }, "Sweeper re-queued stuck cancellations");
  return queued;
}

// The customer-facing half of the safety net: cancelled bookings whose "you were refunded" e-mail
// was never queued (the server died, or Redis was down, in the moment between "cancelled" and
// "queue the e-mail"). Same rule as the ticket e-mail sweeper: only bookings with NO job at all.
// A job that failed for good (e.g. an address Resend refuses) is left alone, so we never spam.
export async function sweepMissingCancellationEmails(): Promise<number> {
  const now = Date.now();
  const missing = await Booking.find({
    status: "cancelled",
    cancellationEmailSentAt: null, // matches "never set"
    cancelledAt: {
      $gte: new Date(now - 3 * 24 * 60 * 60 * 1000),
      $lte: new Date(now - 2 * 60 * 1000), // give the normal path time to queue its own job
    },
  })
    .select("_id")
    .sort({ cancelledAt: 1 })
    .limit(BATCH_SIZE)
    .lean();

  let queued = 0;
  for (const { _id } of missing) {
    const id = _id.toString();
    if (await emailQueue.getJob(cancelEmailJobId(id))) continue;
    await enqueueCancellationEmail(id);
    queued++;
  }
  if (queued > 0)
    logger.warn({ queued }, "Sweeper queued missing cancellation e-mails");
  return queued;
}
