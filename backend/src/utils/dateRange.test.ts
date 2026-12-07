import { describe, expect, it } from "vitest";
import { HttpError } from "./httpError";
import { dayRange } from "./dateRange";

// The tests run with APP_TIMEZONE=Asia/Colombo (UTC+5:30, no daylight saving), set in
// src/test/testEnv.ts. So a Colombo day starts at 18:30 UTC of the PREVIOUS day.
describe("dayRange (a day in the cinema's timezone, not in UTC)", () => {
  it("starts and ends at Colombo midnight", () => {
    const { start, end } = dayRange("2026-11-20");
    expect(start.toISOString()).toBe("2026-11-19T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-11-20T18:30:00.000Z");
  });

  it("is exactly 24 hours long", () => {
    const { start, end } = dayRange("2026-11-20");
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("is end-EXCLUSIVE: the end of one day is the start of the next", () => {
    expect(dayRange("2026-11-20").end).toEqual(dayRange("2026-11-21").start);
  });

  it("files a 00:30 local show under the LOCAL day, not the UTC day", () => {
    // 00:30 on Nov 21 in Colombo is 19:00 on Nov 20 in UTC.
    const show = new Date("2026-11-20T19:00:00.000Z");
    const nov21 = dayRange("2026-11-21");
    const nov20 = dayRange("2026-11-20");
    expect(show >= nov21.start && show < nov21.end).toBe(true);
    expect(show >= nov20.start && show < nov20.end).toBe(false);
  });

  it.each(["not-a-date", "2026-13-01", "2026-02-30", ""])(
    "answers 400 for the bad date %j",
    (bad) => {
      try {
        dayRange(bad);
        expect.unreachable("dayRange should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(HttpError);
        expect((err as HttpError).status).toBe(400);
      }
    },
  );
});
