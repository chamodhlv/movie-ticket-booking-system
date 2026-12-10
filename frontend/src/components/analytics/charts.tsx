import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney, formatShortDay } from "../../lib/dates";
import type {
  CancellationsReport,
  OccupancyReport,
  SalesReport,
  TopMoviesReport,
} from "../../types/analytics";
import { compactMoney, percentLabel } from "./format";
import { Empty } from "./ui";

// One palette for every chart. Recharts draws SVG, which Tailwind classes can't style, so the
// colors live here as plain values (they match the emerald / slate theme of the site).
const COLOR = {
  net: "#F5C518", // cinema gold: net revenue
  tickets: "#38BDF8", // tertiary sky blue
  refunded: "#f59e0b", // amber
  grid: "#27272A", // zinc-800
  axis: "#71717A", // zinc-500
};
const AXIS = { stroke: COLOR.axis, fontSize: 12, tickLine: false } as const;
const TOOLTIP_STYLE = {
  background: "#121216",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: 8,
  color: "#E4E4E7",
  fontSize: 12,
};

// Recharts hands its tooltip function the hovered row in payload[0].payload.
function TipBox({
  title,
  lines,
}: {
  title: string;
  lines: [string, string][];
}) {
  return (
    <div style={TOOLTIP_STYLE} className="px-3 py-2">
      <p className="mb-1 font-semibold">{title}</p>
      {lines.map(([k, v]) => (
        <p key={k} className="flex justify-between gap-4">
          <span className="text-zinc-400">{k}</span>
          <span>{v}</span>
        </p>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- net revenue + tickets over time
export function SalesChart({ daily }: { daily: SalesReport["daily"] }) {
  const empty = daily.every((d) => d.gross === 0);
  if (empty) return <Empty>No bookings were made in this period.</Empty>;

  return (
    <div
      role="img"
      aria-label={`Net revenue per day (bars) and tickets per day (line) for ${daily.length} days`}
      className="h-72"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={daily}
          margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          {/* minTickGap + preserveStartEnd: with 90 days we show only as many labels as fit */}
          <XAxis
            dataKey="date"
            tickFormatter={formatShortDay}
            minTickGap={24}
            {...AXIS}
          />
          <YAxis
            yAxisId="money"
            tickFormatter={compactMoney}
            width={48}
            {...AXIS}
          />
          <YAxis
            yAxisId="count"
            orientation="right"
            allowDecimals={false}
            width={32}
            {...AXIS}
          />
          <Tooltip
            cursor={{ fill: "#ffffff10" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as
                | SalesReport["daily"][number]
                | undefined;
              if (!active || !d) return null;
              return (
                <TipBox
                  title={formatShortDay(d.date)}
                  lines={[
                    ["Net revenue", formatMoney(d.net)],
                    ["Paid", formatMoney(d.gross)],
                    ["Refunded", formatMoney(d.refunded)],
                    ["Tickets", String(d.tickets)],
                    ["Bookings", String(d.bookings)],
                  ]}
                />
              );
            }}
          />
          <Bar
            yAxisId="money"
            dataKey="net"
            fill={COLOR.net}
            radius={[3, 3, 0, 0]}
          />
          <Line
            yAxisId="count"
            dataKey="tickets"
            stroke={COLOR.tickets}
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------- top movies
export function TopMoviesChart({ items }: { items: TopMoviesReport["items"] }) {
  if (items.length === 0) return <Empty>No ticket sales in this period.</Empty>;
  const height = items.length * 44 + 30;

  return (
    <div
      role="img"
      aria-label={`Top ${items.length} movies by net revenue: ${items.map((i) => i.title).join(", ")}`}
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={items}
          layout="vertical"
          margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
        >
          <CartesianGrid stroke={COLOR.grid} horizontal={false} />
          <XAxis type="number" tickFormatter={compactMoney} {...AXIS} />
          <YAxis
            type="category"
            dataKey="title"
            width={130}
            // Long titles would push the chart off the card: cut them with an ellipsis.
            tickFormatter={(t: string) =>
              t.length > 18 ? `${t.slice(0, 17)}…` : t
            }
            {...AXIS}
          />
          <Tooltip
            cursor={{ fill: "#ffffff10" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as
                | TopMoviesReport["items"][number]
                | undefined;
              if (!active || !d) return null;
              return (
                <TipBox
                  title={d.title}
                  lines={[
                    ["Net revenue", formatMoney(d.net)],
                    ["Tickets", String(d.tickets)],
                    ["Bookings", String(d.bookings)],
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="net" fill={COLOR.net} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------- occupancy
export function OccupancyView({ data }: { data: OccupancyReport }) {
  if (data.totals.shows === 0)
    return <Empty>No showings have taken place in this period yet.</Empty>;

  return (
    <div className="space-y-6">
      <div
        role="img"
        aria-label={`Occupancy per day, overall ${percentLabel(data.totals.percent)}`}
        className="h-60"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data.byDay}
            margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
          >
            <CartesianGrid stroke={COLOR.grid} vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatShortDay}
              minTickGap={24}
              {...AXIS}
            />
            <YAxis
              domain={[0, 100]}
              tickFormatter={(v: number) => `${v}%`}
              width={40}
              {...AXIS}
            />
            {/* The dashed line is the overall average, so each day reads as "above / below normal" */}
            <ReferenceLine
              y={data.totals.percent}
              stroke={COLOR.refunded}
              strokeDasharray="4 4"
            />
            <Tooltip
              cursor={{ fill: "#ffffff10" }}
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload as
                  | OccupancyReport["byDay"][number]
                  | undefined;
                if (!active || !d) return null;
                return (
                  <TipBox
                    title={formatShortDay(d.date)}
                    lines={[
                      ["Occupancy", percentLabel(d.percent)],
                      ["Seats sold", `${d.sold} of ${d.capacity}`],
                      ["Showings", String(d.shows)],
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="percent" fill={COLOR.tickets} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="mb-2 text-left text-xs text-zinc-400">
            By hall, fullest first
          </caption>
          <thead className="text-zinc-400">
            <tr>
              <th className="py-2 pr-3">Hall</th>
              <th className="py-2 pr-3">Cinema</th>
              <th className="py-2 pr-3 text-right">Showings</th>
              <th className="py-2 pr-3 text-right">Seats sold</th>
              <th className="w-40 py-2">Occupancy</th>
            </tr>
          </thead>
          <tbody>
            {data.byHall.map((h) => (
              <tr key={h.hallId} className="border-t border-white/[0.06]">
                <td className="py-2 pr-3 font-medium">{h.hall}</td>
                <td className="py-2 pr-3 text-zinc-300">{h.cinema}</td>
                <td className="py-2 pr-3 text-right">{h.shows}</td>
                <td className="py-2 pr-3 text-right">
                  {h.sold} / {h.capacity}
                </td>
                <td className="py-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#38BDF8]"
                        style={{ width: `${Math.min(100, h.percent)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right tabular-nums">
                      {percentLabel(h.percent)}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- cancellations and refunds
const CAUSE_LABEL: Record<
  CancellationsReport["byCause"][number]["cause"],
  string
> = {
  customer: "Cancelled by customers",
  showing_cancelled: "Showing cancelled by the cinema",
  other: "Other",
};

export function CancellationsView({ data }: { data: CancellationsReport }) {
  if (data.totals.bookings === 0)
    return <Empty>Nothing was cancelled in this period.</Empty>;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {data.byCause.map((c) => (
          <div key={c.cause} className="rounded-xl border border-white/[0.06] bg-[#1A1A20] p-4">
            <p className="text-sm text-zinc-300">{CAUSE_LABEL[c.cause]}</p>
            <p className="mt-1 text-xl font-bold">{formatMoney(c.refunded)}</p>
            <p className="text-xs text-zinc-400">
              refunded · {c.bookings} booking{c.bookings === 1 ? "" : "s"} ·{" "}
              {c.tickets} ticket
              {c.tickets === 1 ? "" : "s"}
            </p>
          </div>
        ))}
      </div>

      <div
        role="img"
        aria-label={`Money refunded per day, ${formatMoney(data.totals.refunded)} in total`}
        className="h-52"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data.daily}
            margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
          >
            <CartesianGrid stroke={COLOR.grid} vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatShortDay}
              minTickGap={24}
              {...AXIS}
            />
            <YAxis tickFormatter={compactMoney} width={48} {...AXIS} />
            <Tooltip
              cursor={{ fill: "#ffffff10" }}
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload as
                  | CancellationsReport["daily"][number]
                  | undefined;
                if (!active || !d) return null;
                return (
                  <TipBox
                    title={formatShortDay(d.date)}
                    lines={[
                      ["Refunded", formatMoney(d.refunded)],
                      ["Bookings", String(d.bookings)],
                    ]}
                  />
                );
              }}
            />
            <Bar
              dataKey="refunded"
              fill={COLOR.refunded}
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
