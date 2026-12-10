import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { cancelBookingRequest } from "../api/bookings";
import { getErrorMessage } from "../api/errors";
import { formatDayLabel, formatMoney, formatTime } from "../lib/dates";
import type { CancellationOffer } from "../types/bookings";

// "Cancel booking" with a confirmation step. The refund rule is NOT decided here: the server sends
// `offer` (can you still cancel, and what would you get back) and we only display it. So changing
// the refund policy later never needs a frontend change.
export default function CancelBookingPanel({
  bookingId,
  offer,
}: {
  bookingId: string;
  offer: CancellationOffer;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  // After ANY outcome, reload what the screens show: this ticket (it now says cancelled, or the
  // offer changed), and the list on "My bookings".
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ticket", bookingId] }),
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] }),
    ]);

  const cancel = useMutation({
    mutationFn: () => cancelBookingRequest(bookingId),
    onSuccess: refresh,
    // e.g. "Cancellations closed at ..." because the clock ran out while the panel was open, or
    // "already cancelled" after a double click. Refresh so the page shows the truth.
    onError: refresh,
  });

  const when = `${formatDayLabel(offer.closesAt)}, ${formatTime(offer.closesAt)}`;

  if (!offer.allowed)
    return (
      <p className="mt-4 rounded-lg border border-white/[0.06] bg-[#121216] px-3 py-2 text-sm text-zinc-400">
        Cancellations closed on {when}. This booking can no longer be refunded.
      </p>
    );

  return (
    <section
      className="mt-4 rounded-2xl border border-white/[0.08] bg-[#121216] p-4"
      aria-label="Cancel booking"
    >
      {!confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">
            You can cancel until <span className="text-[#E4E4E7]">{when}</span>{" "}
            and get{" "}
            {offer.refundPercent === 100
              ? "everything back"
              : `${offer.refundPercent}% back`}
            .
          </p>
          <button
            onClick={() => setConfirming(true)}
            className="rounded-lg border border-red-800 px-4 py-2 text-sm text-red-300 transition hover:bg-red-950"
          >
            Cancel booking
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="font-medium text-[#E4E4E7]">Cancel this booking?</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300">
            <li>
              You'll be refunded{" "}
              <strong className="text-[#F5C518]">
                {formatMoney(offer.refundAmount)}
              </strong>{" "}
              to the card you paid with. Banks usually take 5 to 10 business
              days to show it.
            </li>
            <li>The seats go back on sale and this ticket stops working.</li>
            <li>This can't be undone.</li>
          </ul>
          {cancel.isError && (
            <p
              role="alert"
              className="rounded-lg border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300"
            >
              {getErrorMessage(cancel.error)}
            </p>
          )}
          <div className="flex gap-3">
            <button
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
            >
              {cancel.isPending ? "Cancelling…" : "Yes, cancel booking"}
            </button>
            <button
              onClick={() => {
                setConfirming(false);
                cancel.reset();
              }}
              disabled={cancel.isPending}
              className="rounded-lg border border-white/10 bg-[#1A1A20] px-4 py-2 text-sm text-[#E4E4E7] transition hover:bg-white/10 disabled:opacity-50"
            >
              Keep booking
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
