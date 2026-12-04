import { describe, expect, it } from "vitest";
import { HttpError } from "../../utils/httpError";
import { priceSeats } from "./pricing";

// A tiny hall: row A has two standard seats, row B has a premium and a vip seat.
const layout = [
  {
    seats: [
      { id: "A1", type: "standard" },
      { id: "A2", type: "standard" },
    ],
  },
  {
    seats: [
      { id: "B1", type: "premium" },
      { id: "B2", type: "vip" },
    ],
  },
];
const prices = { standard: 100000, premium: 150000, vip: 250000 };

describe("priceSeats (the SERVER decides the price)", () => {
  it("prices each seat by its type and adds up the total", () => {
    const { lines, total } = priceSeats(prices, layout, ["A1", "B1", "B2"]);
    expect(lines).toEqual([
      { seatId: "A1", type: "standard", price: 100000 },
      { seatId: "B1", type: "premium", price: 150000 },
      { seatId: "B2", type: "vip", price: 250000 },
    ]);
    expect(total).toBe(500000);
  });

  it("keeps the order of the seats it was given", () => {
    const { lines } = priceSeats(prices, layout, ["B2", "A1"]);
    expect(lines.map((l) => l.seatId)).toEqual(["B2", "A1"]);
  });

  it("gives 0 for no seats", () => {
    expect(priceSeats(prices, layout, [])).toEqual({ lines: [], total: 0 });
  });

  it("refuses a seat that is not in the hall (409)", () => {
    try {
      priceSeats(prices, layout, ["A1", "Z9"]);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(409);
      expect((err as HttpError).message).toBe("Seat Z9 no longer exists");
    }
  });

  it.each([
    ["the price is missing", { standard: 100000 }],
    ["the price is null", { standard: 100000, vip: null }],
    ["there is no price list", null],
    ["the price list is undefined", undefined],
  ])("refuses a vip seat when %s (409)", (_name, list) => {
    try {
      priceSeats(list, layout, ["B2"]);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(409);
      expect((err as HttpError).message).toBe("No price is set for vip seats");
    }
  });

  it("accepts a price of 0 (a free seat is still a price)", () => {
    // `price === undefined || price === null` must NOT treat 0 as "missing".
    const { total } = priceSeats({ standard: 0 }, layout, ["A1"]);
    expect(total).toBe(0);
  });
});
