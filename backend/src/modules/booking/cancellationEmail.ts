import { DateTime } from "luxon";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { escapeHtml } from "../../utils/escapeHtml";
import { sendMail } from "../email/mailer";
import {
  loadTicketData,
  bookingReference,
  type TicketData,
} from "../tickets/ticket.service";
import { Booking } from "./booking.model";

const money = (minorUnits: number, currency: string) =>
  new Intl.NumberFormat("en-LK", { style: "currency", currency }).format(
    minorUnits / 100,
  );

// Pure: data in, text out (like buildTicketEmail).
export function buildCancellationEmail(data: TicketData) {
  const { booking, showtime, movie, cinema, user } = data;
  const start = DateTime.fromJSDate(showtime.startTime).setZone(
    env.APP_TIMEZONE,
  );
  const when = `${start.toFormat("cccc, d LLLL yyyy")} at ${start.toFormat("h:mm a")}`;
  const reference = bookingReference(booking._id);
  const refund = booking.refundAmount ?? 0;

  // The two reasons read differently: one the customer chose, one WE did to them.
  const headline =
    booking.cancelCause === "showing_cancelled"
      ? "We're sorry: this showing was cancelled by the cinema."
      : "Your booking has been cancelled.";
  const refundLine =
    refund > 0
      ? `A refund of ${money(refund, booking.currency)} is on its way to the card you paid with. Banks usually take 5 to 10 business days to show it.`
      : "No payment is being refunded for this booking.";

  const subject = `Cancelled: ${movie.title} (${reference})`;

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;">
          <tr><td style="background:#111827;padding:18px 24px;color:#ffffff;font-size:18px;font-weight:700;">🎬 CineBook</td></tr>
          <tr><td style="padding:24px;">
            <p style="margin:0 0 4px;color:#6b7280;font-size:14px;">Hi ${escapeHtml(user.name)},</p>
            <h1 style="margin:0 0 16px;color:#111827;font-size:20px;">${headline}</h1>
            <p style="margin:0 0 4px;color:#111827;font-size:16px;font-weight:700;">${escapeHtml(movie.title)}</p>
            <p style="margin:0 0 16px;color:#6b7280;font-size:14px;">${escapeHtml(cinema.name)} · ${when}<br>Booking reference ${reference}</p>
            <p style="margin:0;color:#111827;font-size:14px;line-height:1.5;">${refundLine}</p>
            <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">The ticket for this booking is no longer valid.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  const text = [
    `Hi ${user.name},`,
    "",
    headline,
    `${movie.title}, ${cinema.name}, ${when}`,
    `Booking reference: ${reference}`,
    "",
    refundLine,
    "The ticket for this booking is no longer valid.",
  ].join("\n");

  return { subject, html, text };
}

export async function sendCancellationEmail(
  bookingId: Types.ObjectId,
): Promise<"sent" | "skipped"> {
  const data = await loadTicketData(bookingId);
  if (!data) return "skipped";
  const { booking, user } = data;

  // Only a finished cancellation gets an e-mail (the job is queued after the status flip).
  if (booking.status !== "cancelled") return "skipped";
  if (booking.cancellationEmailSentAt) return "skipped";

  const { subject, html, text } = buildCancellationEmail(data);
  await sendMail({
    to: user.email,
    subject,
    html,
    text,
    idempotencyKey: `cancel-email-${booking._id.toString()}`,
  });
  await Booking.updateOne(
    { _id: booking._id },
    { $set: { cancellationEmailSentAt: new Date() } },
  );
  logger.info(
    { bookingId: booking._id.toString() },
    "Cancellation e-mail sent",
  );
  return "sent";
}
