// All amounts are in minor units (cents), like everywhere else. Dates are "YYYY-MM-DD" days in
// the cinema's timezone. Both match what the backend's analytics module returns.
export type DayRange = { from: string; to: string };

// GET /api/admin/analytics/sales
export type SalesReport = {
  range: DayRange;
  totals: {
    gross: number; // what customers paid
    refunded: number; // what was given back
    net: number; // gross - refunded: money kept
    tickets: number; // seats in still-valid bookings
    bookings: number; // still-valid bookings
    averageOrder: number; // net / bookings
    cancellationRate: number; // % of bookings bought in the period that ended up cancelled
  };
  daily: {
    date: string;
    gross: number;
    refunded: number;
    net: number;
    tickets: number;
    bookings: number;
  }[];
};

// GET /api/admin/analytics/top-movies
export type TopMoviesReport = {
  range: DayRange;
  items: {
    movieId: string;
    title: string;
    net: number;
    tickets: number;
    bookings: number;
  }[];
};

// GET /api/admin/analytics/occupancy
export type OccupancyReport = {
  range: DayRange;
  totals: { shows: number; sold: number; capacity: number; percent: number };
  byDay: {
    date: string;
    shows: number;
    sold: number;
    capacity: number;
    percent: number;
  }[];
  byHall: {
    hallId: string;
    hall: string;
    cinema: string;
    shows: number;
    sold: number;
    capacity: number;
    percent: number;
  }[];
};

// GET /api/admin/analytics/cancellations
export type CancellationsReport = {
  range: DayRange;
  totals: { bookings: number; tickets: number; refunded: number };
  byCause: {
    cause: "customer" | "showing_cancelled" | "other";
    bookings: number;
    tickets: number;
    refunded: number;
  }[];
  daily: { date: string; bookings: number; refunded: number }[];
  inProgress: { bookings: number; refunded: number }; // refunds being processed right now
};

// What every report accepts.
export type AnalyticsParams = { from: string; to: string; cinema?: string };
