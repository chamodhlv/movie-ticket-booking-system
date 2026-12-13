import { DateTime } from "luxon";
import mongoose from "mongoose";
import { connectMongo } from "../config/db";
import { env } from "../config/env";
import { Booking } from "../modules/booking/booking.model";
import { Movie } from "../modules/catalog/movie.model";
import { Cinema } from "../modules/catalog/cinema.model";
import { Hall } from "../modules/catalog/hall.model";
import { Showtime } from "../modules/catalog/showtime.model";

type SeatDef = { id: string; number: number; col: number; type: string };
type RowDef = { label: string; seats: SeatDef[] };

// Builds a realistic seat map: rows A, B, C...; `aisleAfter` lists the seat numbers
// after which an empty column (an aisle) is inserted; the LAST rows are "premium".
function buildLayout(
  rowCount: number,
  seatsPerRow: number,
  aisleAfter: number[],
  premiumRows: number,
) {
  const rows: RowDef[] = [];
  let columns = 0;

  for (let r = 0; r < rowCount; r++) {
    const label = String.fromCharCode(65 + r); // 65 is "A" in ASCII
    const seats: SeatDef[] = [];
    let col = 0;

    for (let n = 1; n <= seatsPerRow; n++) {
      seats.push({
        id: `${label}${n}`,
        number: n,
        col,
        type: r >= rowCount - premiumRows ? "premium" : "standard",
      });
      col++;
      if (aisleAfter.includes(n)) col++; // skipping one column = a visible aisle gap
    }
    columns = Math.max(columns, col);
    rows.push({ label, seats });
  }
  return { columns, rows };
}

const countSeats = (layout: { rows: RowDef[] }) =>
  layout.rows.reduce((sum, row) => sum + row.seats.length, 0);

// ================================================================================================
// THE FILMS. Edit this list to change the catalog.
// ================================================================================================

// POSTER ADDRESSES. Paste the real address of each poster image here (an https link).
// While a poster is "" the film gets a plain grey placeholder card instead, so the site still works.
// How to read the addresses from a running site (PowerShell), so you don't have to hunt for them:
//   (Invoke-RestMethod "http://localhost:8080/api/movies?limit=50").items | Select-Object title, posterUrl
const POSTERS: Record<string, string> = {
  "Avengers: Doomsday": "",
  "Dune: Part Three": "",
  "The Angry Birds Movie 3": "",
  "Jumanji: Open World": "",
};

const placeholder = (title: string) =>
  `https://placehold.co/400x600/1e293b/e2e8f0/png?text=${encodeURIComponent(title)}`;
const poster = (title: string) => POSTERS[title] || placeholder(title);

// The titles, taglines and release dates come from the posters on the site. DURATIONS, GENRES AND
// AGE RATINGS ARE PLACEHOLDERS: they are not official figures. Change them to the real ones.
// Rule: a film may not be longer than 190 minutes, or its shows would overlap (checked below).
const MOVIE_DEFS = [
  {
    title: "Avengers: Doomsday",
    description: "Earth's mightiest heroes face their greatest threat yet.",
    durationMinutes: 150,
    genres: ["Action", "Sci-Fi"],
    certificate: "PG-13",
    releaseDate: new Date("2026-12-18"),
  },
  {
    title: "Dune: Part Three",
    description: "The epic conclusion of the saga.",
    durationMinutes: 155,
    genres: ["Sci-Fi", "Adventure"],
    certificate: "PG-13",
    releaseDate: new Date("2026-12-18"),
  },
  {
    title: "The Angry Birds Movie 3",
    description: "One big angry family.",
    durationMinutes: 100,
    genres: ["Animation", "Comedy", "Family"],
    certificate: "PG",
    releaseDate: new Date("2026-12-23"),
  },
  {
    title: "Jumanji: Open World",
    description: "Two worlds collide. One final game.",
    durationMinutes: 120,
    genres: ["Adventure", "Comedy"],
    certificate: "PG-13",
    releaseDate: new Date("2026-12-25"),
  },
];

// THE SCHEDULE. 4 slots a day, 3.5 hours (210 minutes) apart. A show lasts the film's length plus
// 20 minutes of cleaning, so a film may be at most 190 minutes or two shows in a hall would overlap.
const SLOTS = [
  { h: 10, m: 0 },
  { h: 13, m: 30 },
  { h: 17, m: 0 },
  { h: 20, m: 30 },
];
const SLOT_GAP_MINUTES = 210;
const BUFFER_MINUTES = 20;
const LANGUAGES = ["English", "Sinhala", "Tamil"];
const PRICE_MULTIPLIER: Record<string, number> = {
  "2D": 1,
  "3D": 1.25,
  IMAX: 1.5,
  "4DX": 1.6,
};

async function main() {
  if (env.NODE_ENV === "production")
    throw new Error("Refusing to seed in production");

  // Checked BEFORE the database is touched: a film that is too long would create overlapping shows,
  // and by then the old catalog would already be gone.
  const longest = Math.max(...MOVIE_DEFS.map((m) => m.durationMinutes));
  if (longest + BUFFER_MINUTES > SLOT_GAP_MINUTES) {
    throw new Error(
      `A film is ${longest} minutes long. With ${BUFFER_MINUTES} minutes of cleaning that is more than the ` +
        `${SLOT_GAP_MINUTES} minutes between slots, so shows would overlap. Shorten it or change SLOTS.`,
    );
  }

  await connectMongo();

  // Shows WHICH database is about to be changed (host and name only, never the password), so you
  // can see at a glance whether this is your laptop or the live Atlas cluster.
  console.log(
    `Database: ${mongoose.connection.host}/${mongoose.connection.name}`,
  );

  // SAFETY: this script deletes every showtime. A booking points at its showtime, so deleting
  // them while bookings exist would leave paid tickets pointing at nothing. It stops unless
  // you say you really mean it:   npm run seed:catalog --workspace backend -- --force
  const bookingCount = await Booking.countDocuments();
  if (bookingCount > 0 && !process.argv.includes("--force")) {
    throw new Error(
      `Refusing: this database has ${bookingCount} booking(s) that point at the current showtimes. ` +
        "Seeding would delete those showtimes. Add --force only if you are sure.",
    );
  }

  // DEV / DEMO ONLY: wipes the catalog (movies, cinemas, halls, showtimes). Users are untouched.
  await Promise.all([
    Showtime.deleteMany({}),
    Hall.deleteMany({}),
    Cinema.deleteMany({}),
    Movie.deleteMany({}),
  ]);

  const movies = await Movie.insertMany(
    MOVIE_DEFS.map((m) => ({
      ...m,
      status: "now_showing",
      posterUrl: poster(m.title),
    })),
  );

  const cinemas = await Cinema.insertMany([
    {
      name: "Star Cinema Colombo",
      city: "Colombo",
      address: "12 Main Street, Colombo 03",
      phone: "0110000001",
    },
    {
      name: "Galaxy Multiplex",
      city: "Colombo",
      address: "45 Lake Road, Colombo 07",
      phone: "0110000002",
    },
    {
      name: "Hilltop Cinema",
      city: "Kandy",
      address: "8 Temple Street, Kandy",
      phone: "0810000003",
    },
  ]);

  // Every cinema gets Hall 1 and Hall 2; the first cinema also gets an IMAX hall.
  const hallDefs = cinemas.flatMap((cinema, i) => {
    const defs = [
      {
        name: "Hall 1",
        formats: ["2D"],
        layout: buildLayout(8, 12, [4, 8], 2),
      },
      {
        name: "Hall 2",
        formats: ["2D", "3D"],
        layout: buildLayout(10, 14, [5, 9], 3),
      },
    ];
    if (i === 0)
      defs.push({
        name: "IMAX Hall",
        formats: ["IMAX", "2D"],
        layout: buildLayout(12, 16, [4, 12], 3),
      });
    return defs.map((d) => ({
      cinema: cinema._id,
      name: d.name,
      formats: d.formats,
      seatLayout: d.layout,
      capacity: countSeats(d.layout),
    }));
  });
  const halls = await Hall.insertMany(hallDefs);

  // Showtimes: 4 slots a day for the next 7 days in every hall (see THE SCHEDULE above).
  const nowShowing = movies.filter((m) => m.status === "now_showing");
  const priceFor = (baseUnits: number, format: string) =>
    Math.round(baseUnits * 100 * PRICE_MULTIPLIER[format]); // cents

  const today = DateTime.now().setZone(env.APP_TIMEZONE).startOf("day");
  const showtimes = [];
  let counter = 0;

  for (const hall of halls) {
    for (let day = 0; day < 7; day++) {
      for (const slot of SLOTS) {
        const start = today
          .plus({ days: day })
          .set({ hour: slot.h, minute: slot.m });
        if (start.toMillis() < Date.now()) continue; // don't create shows in the past

        const movie = nowShowing[counter % nowShowing.length];
        const format = hall.formats[counter % hall.formats.length];
        showtimes.push({
          movie: movie._id,
          hall: hall._id,
          cinema: hall.cinema,
          startTime: start.toJSDate(),
          endTime: start
            .plus({ minutes: movie.durationMinutes + BUFFER_MINUTES })
            .toJSDate(),
          language: LANGUAGES[counter % LANGUAGES.length],
          format,
          prices: {
            standard: priceFor(1200, format),
            premium: priceFor(1800, format),
          },
        });
        counter++;
      }
    }
  }
  await Showtime.insertMany(showtimes);

  const withoutPoster = MOVIE_DEFS.filter((m) => !POSTERS[m.title]).map(
    (m) => m.title,
  );
  console.log(
    `Seeded: ${movies.length} movies, ${cinemas.length} cinemas, ${halls.length} halls, ${showtimes.length} showtimes`,
  );
  if (withoutPoster.length > 0) {
    console.log(
      `Placeholder posters used for: ${withoutPoster.join(", ")} (fill in POSTERS at the top of the script)`,
    );
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});