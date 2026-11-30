import { api } from "./client";
import type { CancelResult, MyBookings } from "../types/bookings";

export async function fetchMyBookings() {
  return (await api.get<MyBookings>("/api/bookings")).data;
}

export async function cancelBookingRequest(bookingId: string) {
  return (await api.post<CancelResult>(`/api/bookings/${bookingId}/cancel`))
    .data;
}
