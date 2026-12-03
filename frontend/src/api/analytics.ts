import { api } from "./client";
import type {
  AnalyticsParams,
  CancellationsReport,
  OccupancyReport,
  SalesReport,
  TopMoviesReport,
} from "../types/analytics";

// axios drops params that are `undefined`, so "all cinemas" simply sends no `cinema`.
const get = async <T>(
  path: string,
  params: AnalyticsParams & { limit?: number },
) => (await api.get<T>(`/api/admin/analytics/${path}`, { params })).data;

export const fetchSales = (p: AnalyticsParams) => get<SalesReport>("sales", p);
export const fetchTopMovies = (p: AnalyticsParams) =>
  get<TopMoviesReport>("top-movies", { ...p, limit: 8 });
export const fetchOccupancy = (p: AnalyticsParams) =>
  get<OccupancyReport>("occupancy", p);
export const fetchCancellations = (p: AnalyticsParams) =>
  get<CancellationsReport>("cancellations", p);
