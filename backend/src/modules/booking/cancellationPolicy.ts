import { REFUND_TIERS } from "./booking.constants";

const HOUR_MS = 60 * 60 * 1000;

// How many hours before the show the LAST tier ends: after that, cancelling is closed.
export const cancellationClosesHoursBefore = () =>
  Math.min(...REFUND_TIERS.map((t) => t.minHoursBefore));

export type CancellationOffer = {
  allowed: boolean; // can the customer still cancel right now?
  refundPercent: number;
  refundAmount: number; // minor units (cents)
  closesAt: Date; // the last moment a cancellation is accepted
};

// What would happen if the customer cancelled NOW? A pure function (no database), so the ticket
// page, the booking list and the cancel endpoint all give the same answer from the same rule.
export function cancellationOffer(
  totalAmount: number,
  showStart: Date,
  now: Date = new Date(),
): CancellationOffer {
  // Most generous first (largest "hours before" first), then take the first one that fits.
  const tiers = [...REFUND_TIERS].sort(
    (a, b) => b.minHoursBefore - a.minHoursBefore,
  );
  const msBefore = showStart.getTime() - now.getTime();
  const tier = tiers.find((t) => msBefore >= t.minHoursBefore * HOUR_MS);

  // After the LAST tier's deadline nothing is offered any more.
  const lastTier = tiers[tiers.length - 1];
  const closesAt = new Date(
    showStart.getTime() - lastTier.minHoursBefore * HOUR_MS,
  );

  if (!tier)
    return { allowed: false, refundPercent: 0, refundAmount: 0, closesAt };
  return {
    allowed: true,
    refundPercent: tier.percent,
    // Math.floor: money is a whole number of cents, so a percentage can never create half a cent.
    refundAmount: Math.floor((totalAmount * tier.percent) / 100),
    closesAt,
  };
}
