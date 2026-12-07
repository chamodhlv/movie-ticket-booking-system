import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { buildCancellationEmail } from "../booking/cancellationEmail";
import { bookingReference, type TicketData } from "./ticket.service";
import { buildTicketEmail } from "./ticketEmail";

// The e-mail builders are PURE (data in, text out), so we can feed them made-up data and never
// touch the database. TicketData is the (big) type of what loadTicketData returns; we only fill
// the fields the e-mails read, then tell TypeScript "trust me" with `as unknown as TicketData`.
const bookingId = new Types.ObjectId("65f1c0a1b2c3d4e5f6a7b8c9");

function makeData(overrides: {
  userName?: string;
  movieTitle?: string;
  seatIds?: string[];
  totalAmount?: number;
  refundAmount?: number;
  cancelCause?: "customer" | "showing_cancelled";
}): TicketData {
  return {
    booking: {
      _id: bookingId,
      seats: (overrides.seatIds ?? ["A1"]).map((seatId) => ({
        seatId,
        type: "standard",
        price: 100000,
      })),
      totalAmount: overrides.totalAmount ?? 250000,
      currency: "LKR",
      refundAmount: overrides.refundAmount,
      cancelCause: overrides.cancelCause,
    },
    manualCode: "K7M29QXP",
    // 13:30 UTC = 19:00 (7:00 PM) in Colombo, on Friday 20 November 2026
    showtime: {
      startTime: new Date("2026-11-20T13:30:00.000Z"),
      format: "IMAX",
      language: "English",
    },
    movie: { title: overrides.movieTitle ?? "Dune: Part Two" },
    cinema: { name: "Savoy", city: "Colombo" },
    hall: { name: "Hall 1" },
    user: { name: overrides.userName ?? "Nimal" },
  } as unknown as TicketData;
}

describe("bookingReference", () => {
  it("is the last 8 characters of the booking id, uppercased", () => {
    // id = 65f1c0a1 b2c3d4e5 f6a7b8c9  ->  last 8 characters = f6a7b8c9
    expect(bookingReference(bookingId)).toBe("F6A7B8C9");
    expect(bookingReference("65f1c0a1b2c3d4e5f6a7b8c9")).toBe("F6A7B8C9");
  });
});

describe("buildTicketEmail", () => {
  const qr = "cid:ticket-qr";

  it("puts the movie and the booking reference in the subject", () => {
    const { subject } = buildTicketEmail(makeData({}), qr);
    expect(subject).toBe(
      `Your tickets for Dune: Part Two (${bookingReference(bookingId)})`,
    );
  });

  it("shows the time the way the CINEMA's clock shows it (Colombo), not UTC", () => {
    const { html, text } = buildTicketEmail(makeData({}), qr);
    expect(html).toContain("Friday, 20 November 2026");
    // Case-insensitive: Luxon writes the meridiem as "PM" or "pm" depending on the computer's
    // language settings, and a test must pass on every computer.
    expect(text).toMatch(/Time: 7:00\s?pm/i);
  });

  it("sorts seats the way people read them: A2, A9, A10 (not A10, A2, A9)", () => {
    const { text } = buildTicketEmail(
      makeData({ seatIds: ["A10", "A2", "A9"] }),
      qr,
    );
    expect(text).toContain("Seats: A2, A9, A10");
  });

  it("shows the backup code with a dash, in both the HTML and the plain text", () => {
    const { html, text } = buildTicketEmail(makeData({}), qr);
    expect(html).toContain("K7M2-9QXP");
    expect(text).toContain("K7M2-9QXP");
  });

  it("links to the online ticket and uses the given QR source", () => {
    const { html, text } = buildTicketEmail(makeData({}), qr);
    const url = `http://localhost:5173/tickets/${bookingId.toString()}`;
    expect(html).toContain(`href="${url}"`);
    expect(text).toContain(url);
    expect(html).toContain('src="cid:ticket-qr"');
  });

  it("formats the total in the booking's currency", () => {
    const { text } = buildTicketEmail(makeData({ totalAmount: 250000 }), qr);
    // 250000 cents = 2,500.00. (The space after the currency code is a NON-BREAKING space in
    // Intl output, so we only check the number.)
    expect(text).toMatch(/Total paid: .*2,500\.00/);
  });

  it("ESCAPES a customer name and a movie title in the HTML (no injected markup)", () => {
    const { html } = buildTicketEmail(
      makeData({
        userName: `<img src=x onerror=alert(1)>`,
        movieTitle: `Tom & Jerry <script>`,
      }),
      qr,
    );
    expect(html).not.toContain("<img src=x onerror");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("Tom &amp; Jerry &lt;script&gt;");
  });

  it("does NOT escape the plain-text and subject versions (they are not HTML)", () => {
    const { subject, text } = buildTicketEmail(
      makeData({ movieTitle: "Tom & Jerry" }),
      qr,
    );
    expect(subject).toContain("Tom & Jerry");
    expect(text).toContain("Tom & Jerry");
    expect(text).not.toContain("&amp;");
  });
});

describe("buildCancellationEmail", () => {
  it("customer cancellation: normal headline and the refund amount", () => {
    const { subject, html, text } = buildCancellationEmail(
      makeData({ cancelCause: "customer", refundAmount: 250000 }),
    );
    expect(subject).toBe(
      `Cancelled: Dune: Part Two (${bookingReference(bookingId)})`,
    );
    expect(html).toContain("Your booking has been cancelled.");
    expect(text).toMatch(/A refund of .*2,500\.00 is on its way/);
  });

  it("cancelled by the cinema: says sorry", () => {
    const { html, text } = buildCancellationEmail(
      makeData({ cancelCause: "showing_cancelled", refundAmount: 250000 }),
    );
    expect(html).toContain("this showing was cancelled by the cinema");
    expect(text).toContain("this showing was cancelled by the cinema");
  });

  it("no refund: says so instead of promising money", () => {
    for (const refundAmount of [0, undefined]) {
      const { text } = buildCancellationEmail(
        makeData({ cancelCause: "customer", refundAmount }),
      );
      expect(text).toContain("No payment is being refunded");
      expect(text).not.toContain("A refund of");
    }
  });

  it("escapes the customer name and the movie title in the HTML", () => {
    const { html } = buildCancellationEmail(
      makeData({ userName: "<b>Bob</b>", movieTitle: "<i>Film</i>" }),
    );
    expect(html).not.toContain("<b>Bob</b>");
    expect(html).not.toContain("<i>Film</i>");
    expect(html).toContain("&lt;b&gt;Bob&lt;/b&gt;");
  });
});
