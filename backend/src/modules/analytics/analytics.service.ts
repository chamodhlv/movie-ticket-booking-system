import { DateTime } from "luxon";
import { Types, type PipelineStage } from "mongoose";
import { env } from "../../config/env";
import { dayRange } from "../../utils/dateRange";
import { HttpError } from "../../utils/httpError";
import { Booking } from "../booking/booking.model";
import { Cinema } from "../catalog/cinema.model";
import { Hall } from "../catalog/hall.model";
import { Movie } from "../catalog/movie.model";
import { Showtime } from "../catalog/showtime.model";

// =====================================================================================
// ADMIN ANALYTICS. Every report is a MongoDB AGGREGATION PIPELINE: a list of stages, where each
// stage takes the documents the previous stage produced.
//
//   $match   keep only the documents we want            (like WHERE)
//   $lookup  attach the matching document from another collection   (like JOIN)
//   $group   collapse many documents into one per key, adding numbers up   (like GROUP BY + SUM)
//   $sort / $limit / $facet / $project ...
//
// Why do the adding-up INSIDE the database instead of loading bookings and summing in JavaScript?
// Ten thousand bookings would travel over the network and sit in memory just to produce thirty
// numbers. A pipeline sends back only the thirty numbers.
//
// THE DEFINITIONS (what the numbers mean; the page repeats them under each chart):
//   gross     = what customers paid (totalAmount) for bookings BOUGHT in the period
//   refunded  = what was given back (refundAmount) for those bookings, if they were cancelled
//   NET       = gross - refunded. This is "money kept". Your choice for revenue.
//   tickets   = seats in bookings that are still valid (confirmed or used). Cancelled seats don't count.
//   Revenue and tickets are filed under the day the ticket was BOUGHT (your choice), in the
//   cinema's timezone. So a booking bought on the 3rd and cancelled on the 9th lowers the 3rd.
// =====================================================================================

const TZ = env.APP_TIMEZONE;
const MAX_DAYS = 366;
const ACTIVE = ["confirmed", "used"]; // tickets that still get you in
const REFUNDED = ["cancelling", "cancelled"]; // money that is going / has gone back

// "2026-11-20" in the cinema's timezone, computed by MongoDB. HARD PART: grouping by day in UTC
// would file a 1am Colombo purchase under the PREVIOUS day. Passing `timezone` makes MongoDB cut
// the days where the cinema's day really starts.
const dayOf = (field: string) => ({
  $dateToString: { format: "%Y-%m-%d", date: field, timezone: TZ },
});

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0; // 1 decimal, e.g. 36.4

// ---------------------------------------------------------------- the date range
export type Range = { from: string; to: string; start: Date; end: Date };

// `from` and `to` are whole DAYS ("2026-11-01"), both included, in the cinema's timezone.
// `start` is the first moment of `from`; `end` is the first moment AFTER the last day, so
// queries use  start <= x < end  and no booking at 23:59:59.999 is ever lost.
export function resolveRange(fromIso?: string, toIso?: string): Range {
  const today = DateTime.now().setZone(TZ).startOf("day");
  const to = toIso ? DateTime.fromISO(toIso, { zone: TZ }) : today;
  const from = fromIso
    ? DateTime.fromISO(fromIso, { zone: TZ })
    : to.minus({ days: 29 });
  if (!from.isValid || !to.isValid)
    throw new HttpError(400, "Invalid date, use YYYY-MM-DD");
  if (from > to)
    throw new HttpError(400, "The start date must not be after the end date");
  const days =
    Math.round(to.startOf("day").diff(from.startOf("day"), "days").days) + 1;
  if (days > MAX_DAYS)
    throw new HttpError(400, `Pick at most ${MAX_DAYS} days at a time`);

  const f = from.toFormat("yyyy-MM-dd");
  const t = to.toFormat("yyyy-MM-dd");
  return { from: f, to: t, start: dayRange(f).start, end: dayRange(t).end };
}

// Every day of the range, so a chart has a point for quiet days too (MongoDB only returns days
// that HAD bookings, which would make the line jump over the gaps).
function listDays(range: Range): string[] {
  const days: string[] = [];
  let d = DateTime.fromISO(range.from, { zone: TZ });
  const last = DateTime.fromISO(range.to, { zone: TZ });
  while (d <= last) {
    days.push(d.toFormat("yyyy-MM-dd"));
    d = d.plus({ days: 1 });
  }
  return days;
}

// ---------------------------------------------------------------- shared pipeline pieces
// Each booking remembers its showtime, but the CINEMA and the MOVIE live on the showtime. So to
// filter by cinema or group by movie, we $lookup the showtime onto every booking first.
function joinShowtime(cinema?: Types.ObjectId): PipelineStage[] {
  const stages: PipelineStage[] = [
    {
      $lookup: {
        from: Showtime.collection.name,
        localField: "showtime",
        foreignField: "_id",
        as: "show",
      },
    },
    { $unwind: "$show" }, // one showtime per booking, so this just turns [x] into x
  ];
  if (cinema) stages.push({ $match: { "show.cinema": cinema } });
  return stages;
}

// The per-booking numbers every sales report adds up. Written once so all reports agree.
const bookingMoney: PipelineStage[] = [
  {
    $addFields: {
      refunded: {
        $cond: [
          { $in: ["$status", REFUNDED] },
          { $ifNull: ["$refundAmount", 0] },
          0,
        ],
      },
      isActive: { $in: ["$status", ACTIVE] },
    },
  },
  {
    $addFields: {
      net: { $subtract: ["$totalAmount", "$refunded"] },
      // Seats count only while the ticket is valid.
      activeSeats: { $cond: ["$isActive", { $size: "$seats" }, 0] },
      activeBookings: { $cond: ["$isActive", 1, 0] },
      refundedBookings: { $cond: [{ $in: ["$status", REFUNDED] }, 1, 0] },
    },
  },
];

// ---------------------------------------------------------------- 1. revenue and tickets over time
export async function salesReport(range: Range, cinema?: Types.ObjectId) {
  const rows = await Booking.aggregate<{
    _id: string;
    gross: number;
    refunded: number;
    net: number;
    tickets: number;
    bookings: number;
    total: number;
    cancelled: number;
  }>([
    // Index on createdAt makes this first stage cheap: only the period's bookings go further.
    { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
    ...joinShowtime(cinema),
    ...bookingMoney,
    {
      $group: {
        _id: dayOf("$createdAt"),
        gross: { $sum: "$totalAmount" },
        refunded: { $sum: "$refunded" },
        net: { $sum: "$net" },
        tickets: { $sum: "$activeSeats" },
        bookings: { $sum: "$activeBookings" },
        total: { $sum: 1 },
        cancelled: { $sum: "$refundedBookings" },
      },
    },
  ]);

  const byDay = new Map(rows.map((r) => [r._id, r]));
  const daily = listDays(range).map((date) => {
    const r = byDay.get(date);
    return {
      date,
      gross: r?.gross ?? 0,
      refunded: r?.refunded ?? 0,
      net: r?.net ?? 0,
      tickets: r?.tickets ?? 0,
      bookings: r?.bookings ?? 0,
    };
  });

  const sum = (pick: (r: (typeof rows)[number]) => number) =>
    rows.reduce((acc, r) => acc + pick(r), 0);
  const net = sum((r) => r.net);
  const bookings = sum((r) => r.bookings);
  const totalBookings = sum((r) => r.total);
  const cancelled = sum((r) => r.cancelled);

  return {
    range: { from: range.from, to: range.to },
    totals: {
      gross: sum((r) => r.gross),
      refunded: sum((r) => r.refunded),
      net,
      tickets: sum((r) => r.tickets),
      bookings, // still-valid bookings
      averageOrder: bookings > 0 ? Math.round(net / bookings) : 0,
      // Of the bookings BOUGHT in this period, how many ended up cancelled?
      cancellationRate: percent(cancelled, totalBookings),
    },
    daily,
  };
}

// ---------------------------------------------------------------- 2. top movies
export async function topMoviesReport(
  range: Range,
  limit: number,
  cinema?: Types.ObjectId,
) {
  const rows = await Booking.aggregate<{
    _id: Types.ObjectId;
    net: number;
    tickets: number;
    bookings: number;
  }>([
    { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
    ...joinShowtime(cinema),
    ...bookingMoney,
    {
      $group: {
        _id: "$show.movie",
        net: { $sum: "$net" },
        tickets: { $sum: "$activeSeats" },
        bookings: { $sum: "$activeBookings" },
      },
    },
    { $match: { $or: [{ net: { $gt: 0 } }, { tickets: { $gt: 0 } }] } }, // skip movies with nothing kept
    { $sort: { net: -1, tickets: -1 } },
    { $limit: limit },
  ]);

  // Titles: one small extra query for just the movies in the result.
  const movies = await Movie.find({ _id: { $in: rows.map((r) => r._id) } })
    .select("title")
    .lean();
  const title = new Map(movies.map((m) => [m._id.toString(), m.title]));

  return {
    range: { from: range.from, to: range.to },
    items: rows.map((r) => ({
      movieId: r._id.toString(),
      title: title.get(r._id.toString()) ?? "(deleted movie)",
      net: r.net,
      tickets: r.tickets,
      bookings: r.bookings,
    })),
  };
}

// ---------------------------------------------------------------- 3. occupancy
// Occupancy = seats sold / seats available, PER SHOWING. So this report is about the shows that
// HAPPENED in the period (not when tickets were bought):
//   - shows that haven't started yet are left out (they are still selling, a percentage would mislead)
//   - cancelled showings are left out (nobody could sit in them)
//   - a seat counts as sold only while its ticket is valid (confirmed or used)
export async function occupancyReport(range: Range, cinema?: Types.ObjectId) {
  const upTo = new Date(Math.min(range.end.getTime(), Date.now()));

  const [result] = await Showtime.aggregate<{
    total: { shows: number; sold: number; capacity: number }[];
    byDay: { _id: string; shows: number; sold: number; capacity: number }[];
    byHall: {
      _id: Types.ObjectId;
      hallName: string;
      cinema: Types.ObjectId;
      shows: number;
      sold: number;
      capacity: number;
    }[];
  }>([
    {
      $match: {
        startTime: { $gte: range.start, $lt: upTo },
        status: "scheduled",
        ...(cinema ? { cinema } : {}),
      },
    },
    {
      $lookup: {
        from: Hall.collection.name,
        localField: "hall",
        foreignField: "_id",
        as: "hallDoc",
      },
    },
    { $unwind: "$hallDoc" },
    // For EVERY showing, count its sold seats with a small pipeline of its own (a "correlated
    // $lookup"). `let` hands this showing's _id to the inner pipeline as $$sid.
    {
      $lookup: {
        from: Booking.collection.name,
        let: { sid: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$showtime", "$$sid"] },
                  { $in: ["$status", ACTIVE] },
                ],
              },
            },
          },
          { $group: { _id: null, sold: { $sum: { $size: "$seats" } } } },
        ],
        as: "sales",
      },
    },
    {
      $project: {
        hall: 1,
        cinema: 1,
        startTime: 1,
        hallName: "$hallDoc.name",
        capacity: "$hallDoc.capacity",
        // A show nobody booked has an empty `sales` array: that means 0 seats sold.
        sold: { $ifNull: [{ $arrayElemAt: ["$sales.sold", 0] }, 0] },
      },
    },
    // $facet runs SEVERAL pipelines over the same documents in one go: here three different
    // ways of adding the same shows up (overall, per day, per hall).
    {
      $facet: {
        total: [
          {
            $group: {
              _id: null,
              shows: { $sum: 1 },
              sold: { $sum: "$sold" },
              capacity: { $sum: "$capacity" },
            },
          },
        ],
        byDay: [
          {
            $group: {
              _id: dayOf("$startTime"),
              shows: { $sum: 1 },
              sold: { $sum: "$sold" },
              capacity: { $sum: "$capacity" },
            },
          },
          { $sort: { _id: 1 } },
        ],
        byHall: [
          {
            $group: {
              _id: "$hall",
              hallName: { $first: "$hallName" },
              cinema: { $first: "$cinema" },
              shows: { $sum: 1 },
              sold: { $sum: "$sold" },
              capacity: { $sum: "$capacity" },
            },
          },
        ],
      },
    },
  ]);

  const cinemas = await Cinema.find({
    _id: { $in: result.byHall.map((h) => h.cinema) },
  })
    .select("name")
    .lean();
  const cinemaName = new Map(cinemas.map((c) => [c._id.toString(), c.name]));

  const t = result.total[0] ?? { shows: 0, sold: 0, capacity: 0 };
  return {
    range: { from: range.from, to: range.to },
    totals: {
      shows: t.shows,
      sold: t.sold,
      capacity: t.capacity,
      percent: percent(t.sold, t.capacity),
    },
    byDay: result.byDay.map((d) => ({
      date: d._id,
      shows: d.shows,
      sold: d.sold,
      capacity: d.capacity,
      percent: percent(d.sold, d.capacity),
    })),
    byHall: result.byHall
      .map((h) => ({
        hallId: h._id.toString(),
        hall: h.hallName,
        cinema: cinemaName.get(h.cinema.toString()) ?? "",
        shows: h.shows,
        sold: h.sold,
        capacity: h.capacity,
        percent: percent(h.sold, h.capacity),
      }))
      .sort((a, b) => b.percent - a.percent), // fullest halls first
  };
}

// ---------------------------------------------------------------- 4. cancellations and refunds
// Unlike the sales report this one is filed under the day the cancellation HAPPENED (cancelledAt):
// "what did we pay back this week?" is a question about events, not about purchases.
export async function cancellationsReport(
  range: Range,
  cinema?: Types.ObjectId,
) {
  const [result] = await Booking.aggregate<{
    byCause: {
      _id: string | null;
      bookings: number;
      tickets: number;
      refunded: number;
    }[];
    daily: { _id: string; bookings: number; refunded: number }[];
  }>([
    {
      $match: {
        status: "cancelled",
        cancelledAt: { $gte: range.start, $lt: range.end },
      },
    },
    ...joinShowtime(cinema),
    {
      $facet: {
        byCause: [
          {
            $group: {
              _id: "$cancelCause",
              bookings: { $sum: 1 },
              tickets: { $sum: { $size: "$seats" } },
              refunded: { $sum: { $ifNull: ["$refundAmount", 0] } },
            },
          },
        ],
        daily: [
          {
            $group: {
              _id: dayOf("$cancelledAt"),
              bookings: { $sum: 1 },
              refunded: { $sum: { $ifNull: ["$refundAmount", 0] } },
            },
          },
        ],
      },
    },
  ]);

  // Refunds that are still being processed right now. Not tied to the date range: it is a
  // "needs attention" number, and it should be 0 almost always.
  const [pending] = await Booking.aggregate<{
    bookings: number;
    refunded: number;
  }>([
    { $match: { status: "cancelling" } },
    ...joinShowtime(cinema),
    {
      $group: {
        _id: null,
        bookings: { $sum: 1 },
        refunded: { $sum: { $ifNull: ["$refundAmount", 0] } },
      },
    },
  ]);

  const label = (c: string | null) =>
    c === "customer" || c === "showing_cancelled" ? c : "other";
  const byCause = result.byCause.map((c) => ({
    cause: label(c._id),
    bookings: c.bookings,
    tickets: c.tickets,
    refunded: c.refunded,
  }));
  const dayMap = new Map(result.daily.map((d) => [d._id, d]));

  return {
    range: { from: range.from, to: range.to },
    totals: {
      bookings: byCause.reduce((a, c) => a + c.bookings, 0),
      tickets: byCause.reduce((a, c) => a + c.tickets, 0),
      refunded: byCause.reduce((a, c) => a + c.refunded, 0),
    },
    byCause,
    daily: listDays(range).map((date) => ({
      date,
      bookings: dayMap.get(date)?.bookings ?? 0,
      refunded: dayMap.get(date)?.refunded ?? 0,
    })),
    inProgress: {
      bookings: pending?.bookings ?? 0,
      refunded: pending?.refunded ?? 0,
    },
  };
}
