import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../utils/httpError";
import { resolveRange } from "./analytics.service";

// Helper: run `fn`, expect an HttpError, give it back so the test can check status and message.
function expectHttpError(fn: () => unknown): HttpError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpError);
    return err as HttpError;
  }
  throw new Error("expected an HttpError but nothing was thrown");
}

describe("resolveRange (the date range of every analytics report)", () => {
  it("turns whole days into start (included) and end (excluded)", () => {
    const range = resolveRange("2026-10-01", "2026-10-05");
    expect(range.from).toBe("2026-10-01");
    expect(range.to).toBe("2026-10-05");
    // Oct 1 00:00 Colombo = Sep 30 18:30 UTC. The end is the first moment AFTER Oct 5 (so Oct 6
    // 00:00 Colombo = Oct 5 18:30 UTC). That is what makes 23:59:59.999 on Oct 5 count.
    expect(range.start.toISOString()).toBe("2026-09-30T18:30:00.000Z");
    expect(range.end.toISOString()).toBe("2026-10-05T18:30:00.000Z");
  });

  it("23:59:59.999 of the last day is inside, 00:00:00.000 of the next day is outside", () => {
    const { start, end } = resolveRange("2026-10-01", "2026-10-05");
    const lastMoment = new Date(end.getTime() - 1); // 23:59:59.999 on Oct 5 (Colombo)
    const firstMomentOfNextDay = new Date("2026-10-05T18:30:00.000Z"); // 00:00:00.000 on Oct 6
    // Reports query with  start <= x < end , so:
    expect(lastMoment >= start && lastMoment < end).toBe(true);
    expect(firstMomentOfNextDay >= start && firstMomentOfNextDay < end).toBe(
      false,
    );
  });

  it("accepts a single day (from = to)", () => {
    const range = resolveRange("2026-10-03", "2026-10-03");
    expect(range.end.getTime() - range.start.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
  });

  it("answers 400 when the start is after the end", () => {
    const err = expectHttpError(() => resolveRange("2026-10-05", "2026-10-01"));
    expect(err.status).toBe(400);
    expect(err.message).toMatch(/start date must not be after the end date/i);
  });

  it.each([
    ["from is not a date", "nope", "2026-10-05"],
    ["to is not a date", "2026-10-01", "nope"],
    ["the day does not exist", "2026-02-30", "2026-03-05"],
  ])("answers 400 when %s", (_name, from, to) => {
    const err = expectHttpError(() => resolveRange(from, to));
    expect(err.status).toBe(400);
    expect(err.message).toMatch(/Invalid date/);
  });

  it("allows exactly 366 days and refuses 367", () => {
    // 2026-01-01 .. 2027-01-01 inclusive is 366 days (2026 is not a leap year: 365 + 1).
    expect(() => resolveRange("2026-01-01", "2027-01-01")).not.toThrow();
    const err = expectHttpError(() => resolveRange("2026-01-01", "2027-01-02"));
    expect(err.status).toBe(400);
    expect(err.message).toMatch(/at most 366 days/);
  });
});

// "Today" comes from the clock, so these tests freeze the clock. We only fake `Date`; faking
// timers like setTimeout is not needed here.
describe("resolveRange defaults (the last 30 days)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("with no dates: the 30 days ending today (30 days including today)", () => {
    vi.setSystemTime(new Date("2026-12-04T10:00:00.000Z")); // 15:30 on Dec 4 in Colombo
    const range = resolveRange();
    expect(range.to).toBe("2026-12-04");
    expect(range.from).toBe("2026-11-05"); // Nov 5 .. Dec 4 = 30 days
  });

  it("'today' is the day in COLOMBO, not in UTC", () => {
    // 19:00 UTC on Dec 4 is already 00:30 on Dec 5 in Colombo.
    vi.setSystemTime(new Date("2026-12-04T19:00:00.000Z"));
    expect(resolveRange().to).toBe("2026-12-05");
  });

  it("only `to` given: counts 30 days back from it", () => {
    vi.setSystemTime(new Date("2026-12-04T10:00:00.000Z"));
    const range = resolveRange(undefined, "2026-10-30");
    expect(range.to).toBe("2026-10-30");
    expect(range.from).toBe("2026-10-01");
  });

  it("only `from` given: runs until today", () => {
    vi.setSystemTime(new Date("2026-12-04T10:00:00.000Z"));
    const range = resolveRange("2026-12-01");
    expect(range.from).toBe("2026-12-01");
    expect(range.to).toBe("2026-12-04");
  });
});
