import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middleware/auth";
import { parseObjectId } from "../../utils/objectId";
import { requestCustomerCancellation } from "./cancellation.service";
import { listMyBookings } from "./history.service";

export const bookingsRouter = Router();

// GET /api/bookings  ->  { upcoming, past, cancelled }   (the logged-in user's own bookings)
bookingsRouter.get("/bookings", requireAuth, async (req, res) => {
  res.json(await listMyBookings(req.user!.id));
});

// A person cancels a handful of bookings in their life; this only stops a script hammering money code.
const cancelLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/bookings/:bookingId/cancel  ->  { status: "cancelled" | "cancelling", refundAmount }
bookingsRouter.post(
  "/bookings/:bookingId/cancel",
  requireAuth,
  cancelLimiter,
  async (req, res) => {
    const bookingId = parseObjectId(req.params.bookingId);
    res.json(await requestCustomerCancellation(bookingId, req.user!.id));
  },
);
