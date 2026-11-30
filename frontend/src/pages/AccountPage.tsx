import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { fetchMyBookings } from "../api/bookings";
import { getErrorMessage } from "../api/errors";
import { useAuth } from "../auth/auth-context";
import { formatDayLabel, formatMoney, formatTime } from "../lib/dates";
import type { BookingListItem, MyBookings } from "../types/bookings";

type Tab = keyof MyBookings;

const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: "upcoming", label: "Upcoming", empty: "No upcoming bookings." },
  { id: "past", label: "Past", empty: "No past bookings yet." },
  { id: "cancelled", label: "Cancelled", empty: "No cancelled bookings." },
];

// The small colored label on each card. One place decides what each state is called.
function statusChip(b: BookingListItem): { label: string; tone: string } {
  const slate = "bg-slate-800 text-slate-300";
  const red = "bg-red-950 text-red-300";
  if (b.status === "cancelling")
    return { label: "Cancelling", tone: "bg-amber-950 text-amber-200" };
  if (b.status === "cancelled")
    return {
      label:
        b.cancelCause === "showing_cancelled"
          ? "Cancelled by cinema"
          : "Cancelled",
      tone: red,
    };
  // Still "confirmed" but filed under Cancelled: the cinema cancelled the show and the
  // refund has not started yet.
  if (b.tab === "cancelled") return { label: "Showing cancelled", tone: red };
  if (b.status === "used") return { label: "Used", tone: slate };
  if (b.tab === "past") return { label: "Not used", tone: slate };
  return { label: "Confirmed", tone: "bg-emerald-950 text-emerald-300" };
}

// The line under the details that tells the customer what they can do or what happened to the money.
function noteFor(b: BookingListItem): string | null {
  if (b.tab === "upcoming" && b.cancellation) {
    const c = b.cancellation;
    const until = `${formatDayLabel(c.closesAt)}, ${formatTime(c.closesAt)}`;
    if (!c.allowed) return "Cancellation is closed.";
    return c.refundPercent === 100
      ? `Free cancellation until ${until}`
      : `Cancel until ${until} for ${c.refundPercent}% back`;
  }
  if (b.status === "cancelling")
    return b.refundAmount
      ? `Refund of ${formatMoney(b.refundAmount)} is being processed`
      : "Cancellation is being processed";
  if (b.tab === "cancelled") {
    if (b.status === "confirmed") return "Your refund is being arranged";
    return b.refundAmount
      ? `Refunded ${formatMoney(b.refundAmount)}`
      : "No refund";
  }
  return null;
}

function BookingCard({ b }: { b: BookingListItem }) {
  const chip = statusChip(b);
  const note = noteFor(b);
  // A cancelled ticket is dimmed so the list reads at a glance.
  const dim = b.tab !== "upcoming" ? "opacity-80" : "";

  return (
    <li className={`flex gap-4 rounded-2xl bg-slate-900 p-4 ${dim}`}>
      {b.movie.posterUrl ? (
        <img
          src={b.movie.posterUrl}
          alt=""
          loading="lazy"
          className="h-28 w-20 shrink-0 rounded-lg bg-slate-800 object-cover"
        />
      ) : (
        <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-2xl">
          🎬
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="truncate text-lg font-semibold">{b.movie.title}</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs ${chip.tone}`}>
            {chip.label}
          </span>
        </div>

        <p className="mt-0.5 text-sm text-slate-300">
          {formatDayLabel(b.startTime)} · {formatTime(b.startTime)}
        </p>
        <p className="text-sm text-slate-400">
          {b.cinema.name}, {b.cinema.city} · {b.hallName} · {b.format}
        </p>
        <p className="mt-1 text-sm">
          <span className="text-slate-400">Seats </span>
          {b.seats.join(", ")}
          <span className="text-slate-500"> · </span>
          {formatMoney(b.totalAmount)}
        </p>

        {note && <p className="mt-2 text-xs text-slate-400">{note}</p>}

        <Link
          to={`/tickets/${b.id}`}
          className="mt-3 inline-block rounded-lg bg-slate-800 px-3 py-1.5 text-sm hover:bg-slate-700"
        >
          {b.tab === "upcoming" ? "View ticket" : "View details"}
        </Link>
      </div>
    </li>
  );
}

export default function AccountPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("upcoming");

  // Not cached between visits on purpose (React Query refetches when the page opens): a booking
  // you just paid for or cancelled should be here the moment you arrive.
  const { data, isLoading, error } = useQuery({
    queryKey: ["my-bookings"],
    queryFn: fetchMyBookings,
  });

  const current = TABS.find((t) => t.id === tab)!;
  const list = data?.[tab] ?? [];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">My bookings</h1>
      <p className="mb-5 text-sm text-slate-400">
        {user?.name} · {user?.email}
      </p>

      <div
        role="tablist"
        aria-label="Booking groups"
        className="mb-4 flex gap-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-1.5 text-sm ${
              tab === t.id
                ? "bg-emerald-600 text-white"
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            {t.label}
            {data && (
              <span className="ml-1.5 opacity-70">{data[t.id].length}</span>
            )}
          </button>
        ))}
      </div>

      {isLoading && <p className="text-slate-400">Loading your bookings…</p>}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300"
        >
          {getErrorMessage(error)}
        </p>
      )}

      {data && list.length === 0 && (
        <div
          role="tabpanel"
          className="rounded-2xl bg-slate-900 p-6 text-center"
        >
          <p className="text-slate-400">{current.empty}</p>
          {tab === "upcoming" && (
            <Link
              to="/"
              className="mt-3 inline-block text-emerald-400 hover:underline"
            >
              Browse movies
            </Link>
          )}
        </div>
      )}

      {list.length > 0 && (
        <ul role="tabpanel" className="space-y-3">
          {list.map((b) => (
            <BookingCard key={b.id} b={b} />
          ))}
        </ul>
      )}
    </main>
  );
}
