import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { fetchCinemas } from "../../api/admin";
import {
  fetchCancellations,
  fetchOccupancy,
  fetchSales,
  fetchTopMovies,
} from "../../api/analytics";
import {
  CancellationsView,
  OccupancyView,
  SalesChart,
  TopMoviesChart,
} from "../../components/analytics/charts";
import { percentLabel } from "../../components/analytics/format";
import { Section, StatCard } from "../../components/analytics/ui";
import { btnSecondary, inputClass } from "../../components/admin/styles";
import { APP_TIMEZONE } from "../../lib/config";
import {
  daysInclusive,
  formatMoney,
  shiftIsoDate,
  todayIso,
} from "../../lib/dates";
import type { AnalyticsParams } from "../../types/analytics";

const PRESETS = [7, 30, 90]; // "last N days", ending today and including it
const MAX_DAYS = 366; // the server refuses more; we explain it before asking

export default function AdminAnalyticsPage() {
  const today = todayIso(); // today in the CINEMA's timezone, same as the server's idea of a day
  const [range, setRange] = useState({
    from: shiftIsoDate(today, -29),
    to: today,
  });
  const [cinema, setCinema] = useState(""); // "" = all cinemas

  // Check the range BEFORE asking the server, so a half-typed date never causes an error.
  const problem =
    !range.from || !range.to
      ? "Pick both dates."
      : range.from > range.to // "YYYY-MM-DD" strings sort in date order, so < and > just work
        ? "The start date must not be after the end date."
        : daysInclusive(range.from, range.to) > MAX_DAYS
          ? `Pick at most ${MAX_DAYS} days at a time.`
          : null;

  const params: AnalyticsParams = {
    from: range.from,
    to: range.to,
    cinema: cinema || undefined,
  };

  // One query per report, all sharing the same filters. Each has the params in its query key, so
  // changing a filter refetches all four, and going back to an earlier filter is instant (cached).
  // keepPreviousData: while the new numbers load, the old ones stay on screen instead of flashing.
  const options = {
    enabled: !problem,
    placeholderData: keepPreviousData,
  } as const;
  const sales = useQuery({
    queryKey: ["admin", "analytics", "sales", params],
    queryFn: () => fetchSales(params),
    ...options,
  });
  const movies = useQuery({
    queryKey: ["admin", "analytics", "movies", params],
    queryFn: () => fetchTopMovies(params),
    ...options,
  });
  const occupancy = useQuery({
    queryKey: ["admin", "analytics", "occupancy", params],
    queryFn: () => fetchOccupancy(params),
    ...options,
  });
  const cancellations = useQuery({
    queryKey: ["admin", "analytics", "cancellations", params],
    queryFn: () => fetchCancellations(params),
    ...options,
  });

  const { data: cinemas = [] } = useQuery({
    queryKey: ["admin", "cinemas"],
    queryFn: fetchCinemas,
  });

  const totals = sales.data?.totals;
  const occ = occupancy.data?.totals;
  const pending = cancellations.data?.inProgress;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-[#E4E4E7]">Analytics</h2>
        <p className="text-sm text-zinc-400">
          Sales, occupancy and refunds. Every day starts and ends on the
          cinema's clock ({APP_TIMEZONE}).
        </p>
      </div>

      {/* ---- filters ---- */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-white/[0.08] bg-[#121216] p-4">
        <div className="flex gap-2" role="group" aria-label="Quick ranges">
          {PRESETS.map((n) => {
            const active =
              range.to === today &&
              range.from === shiftIsoDate(today, -(n - 1));
            return (
              <button
                key={n}
                aria-pressed={active}
                onClick={() =>
                  setRange({ from: shiftIsoDate(today, -(n - 1)), to: today })
                }
                className={`rounded-lg px-3 py-2 text-sm transition ${active ? "bg-[#F5C518] font-semibold text-[#0B0B0D]" : "border border-white/10 bg-[#1A1A20] text-zinc-300 hover:bg-white/10"}`}
              >
                Last {n} days
              </button>
            );
          })}
        </div>
        <label className="text-xs text-zinc-400">
          From
          <input
            type="date"
            value={range.from}
            onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="text-xs text-zinc-400">
          To
          <input
            type="date"
            value={range.to}
            onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="text-xs text-zinc-400">
          Cinema
          <select
            value={cinema}
            onChange={(e) => setCinema(e.target.value)}
            className={`${inputClass} mt-1`}
          >
            <option value="">All cinemas</option>
            {cinemas.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name} ({c.city})
              </option>
            ))}
          </select>
        </label>
        {(cinema ||
          range.from !== shiftIsoDate(today, -29) ||
          range.to !== today) && (
          <button
            className={btnSecondary}
            onClick={() => {
              setCinema("");
              setRange({ from: shiftIsoDate(today, -29), to: today });
            }}
          >
            Reset
          </button>
        )}
      </div>

      {problem && (
        <p
          role="alert"
          className="rounded-lg border border-amber-800 bg-amber-950 px-3 py-2 text-sm text-amber-200"
        >
          {problem}
        </p>
      )}

      {/* Refunds should finish within seconds. If some are still pending, an admin should know. */}
      {pending && pending.bookings > 0 && (
        <p
          role="status"
          className="rounded-lg border border-amber-800 bg-amber-950 px-3 py-2 text-sm text-amber-200"
        >
          {pending.bookings} refund{pending.bookings === 1 ? " is" : "s are"}{" "}
          still being processed ({formatMoney(pending.refunded)}). This clears
          by itself within minutes; if it doesn't, check the server logs.
        </p>
      )}

      {/* ---- the numbers at a glance ---- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label="Net revenue"
          value={totals ? formatMoney(totals.net) : "…"}
          hint={
            totals
              ? `Paid ${formatMoney(totals.gross)} − refunded ${formatMoney(totals.refunded)}`
              : undefined
          }
        />
        <StatCard
          label="Tickets sold"
          value={totals ? String(totals.tickets) : "…"}
          hint={
            totals
              ? `${totals.bookings} booking${totals.bookings === 1 ? "" : "s"}`
              : undefined
          }
        />
        <StatCard
          label="Average order"
          value={totals ? formatMoney(totals.averageOrder) : "…"}
          hint="Net per valid booking"
        />
        <StatCard
          label="Occupancy"
          value={occ ? (occ.shows > 0 ? percentLabel(occ.percent) : "—") : "…"}
          hint={
            occ
              ? occ.shows > 0
                ? `${occ.sold} of ${occ.capacity} seats · ${occ.shows} showings`
                : "No showings yet"
              : undefined
          }
        />
        <StatCard
          label="Cancellation rate"
          value={totals ? percentLabel(totals.cancellationRate) : "…"}
          hint="Of bookings bought in this period"
        />
      </div>

      {/* ---- the reports ---- */}
      <Section
        title="Net revenue and tickets"
        note="Bars: net revenue (paid minus refunded). Line: tickets still valid. Each sale is filed under the day the ticket was BOUGHT, so a later cancellation lowers that day."
        isLoading={sales.isLoading}
        error={sales.error}
      >
        {sales.data && <SalesChart daily={sales.data.daily} />}
      </Section>

      <Section
        title="Top movies"
        note="By net revenue from tickets bought in this period (top 8)."
        isLoading={movies.isLoading}
        error={movies.error}
      >
        {movies.data && <TopMoviesChart items={movies.data.items} />}
      </Section>

      <Section
        title="Occupancy"
        note="Seats sold ÷ seats available, for showings that have taken place in this period. Showings that haven't started and cancelled showings are not counted. The dashed line is the average."
        isLoading={occupancy.isLoading}
        error={occupancy.error}
      >
        {occupancy.data && <OccupancyView data={occupancy.data} />}
      </Section>

      <Section
        title="Cancellations and refunds"
        note="Filed under the day the cancellation happened (not the day of purchase): what did we pay back, and why?"
        isLoading={cancellations.isLoading}
        error={cancellations.error}
      >
        {cancellations.data && <CancellationsView data={cancellations.data} />}
      </Section>
    </div>
  );
}
