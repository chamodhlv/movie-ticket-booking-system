import { Cinema } from "../catalog/cinema.model";
import { Hall } from "../catalog/hall.model";
import { Movie } from "../catalog/movie.model";
import { Showtime } from "../catalog/showtime.model";
import { bookingReference } from "../tickets/ticket.service";
import { Booking } from "./booking.model";
import { cancellationOffer } from "./cancellationPolicy";

// How many of a customer's newest bookings we return. A person's bookings are a short list (tens,
// not millions), so we load them all and sort them into tabs in code. That is much simpler than a
// database "join", and plenty fast at this size.
const MAX_HISTORY = 100;

type Tab = "upcoming" | "past" | "cancelled";

// GET /api/bookings -> { upcoming, past, cancelled }
export async function listMyBookings(userId: string) {
  const bookings = await Booking.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(MAX_HISTORY)
    .lean();
  if (bookings.length === 0) return { upcoming: [], past: [], cancelled: [] };

  // A booking only stores ids. Fetch everything readable with a few batched queries (one per
  // collection, not one per booking).
  const showtimes = await Showtime.find({
    _id: { $in: [...new Set(bookings.map((b) => b.showtime.toString()))] },
  }).lean();
  const showById = new Map(showtimes.map((s) => [s._id.toString(), s]));

  const unique = (ids: unknown[]) => [...new Set(ids.map(String))];
  const [movies, cinemas, halls] = await Promise.all([
    Movie.find({ _id: { $in: unique(showtimes.map((s) => s.movie)) } })
      .select("title posterUrl")
      .lean(),
    Cinema.find({ _id: { $in: unique(showtimes.map((s) => s.cinema)) } })
      .select("name city")
      .lean(),
    Hall.find({ _id: { $in: unique(showtimes.map((s) => s.hall)) } })
      .select("name")
      .lean(),
  ]);
  const movieById = new Map(movies.map((m) => [m._id.toString(), m]));
  const cinemaById = new Map(cinemas.map((c) => [c._id.toString(), c]));
  const hallById = new Map(halls.map((h) => [h._id.toString(), h]));

  const now = new Date();
  const out: Record<Tab, Array<ReturnType<typeof toItem>>> = {
    upcoming: [],
    past: [],
    cancelled: [],
  };

  function toItem(tab: Tab, b: (typeof bookings)[number]) {
    const show = showById.get(b.showtime.toString())!;
    const movie = movieById.get(show.movie.toString());
    const cinema = cinemaById.get(show.cinema.toString());
    const hall = hallById.get(show.hall.toString());
    return {
      id: b._id.toString(),
      reference: bookingReference(b._id),
      status: b.status,
      tab,
      movie: {
        title: movie?.title ?? "Unknown movie",
        posterUrl: movie?.posterUrl ?? "",
      },
      cinema: { name: cinema?.name ?? "", city: cinema?.city ?? "" },
      hallName: hall?.name ?? "",
      format: show.format,
      language: show.language,
      startTime: show.startTime,
      endTime: show.endTime,
      seats: b.seats
        .map((s) => s.seatId)
        .sort((a, c) => a.localeCompare(c, "en", { numeric: true })),
      totalAmount: b.totalAmount,
      currency: b.currency,
      refundAmount: b.refundAmount ?? null,
      cancelCause: b.cancelCause ?? null,
      // Only an upcoming, valid booking can be cancelled, so only it carries an offer.
      cancellation:
        tab === "upcoming"
          ? cancellationOffer(b.totalAmount, show.startTime, now)
          : null,
    };
  }

  for (const b of bookings) {
    const show = showById.get(b.showtime.toString());
    if (!show) continue; // data problem: a booking whose show is gone; skip rather than crash

    let tab: Tab;
    if (b.status === "cancelled" || b.status === "cancelling")
      tab = "cancelled";
    else if (b.status === "used") tab = "past";
    // Paid, unused, but the cinema cancelled the show (its refund is being processed).
    else if (show.status === "cancelled") tab = "cancelled";
    // Paid and unused, and the show is over.
    else if (show.endTime.getTime() < now.getTime()) tab = "past";
    else tab = "upcoming";

    out[tab].push(toItem(tab, b));
  }

  // Next show first for upcoming; most recent first for the rest.
  const time = (x: { startTime: Date }) => x.startTime.getTime();
  out.upcoming.sort((a, b) => time(a) - time(b));
  out.past.sort((a, b) => time(b) - time(a));
  out.cancelled.sort((a, b) => time(b) - time(a));
  return out;
}
