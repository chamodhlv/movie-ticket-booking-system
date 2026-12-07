import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cancellationClosesHoursBefore,
  cancellationOffer,
} from "./cancellationPolicy";

const HOUR = 60 * 60 * 1000;

// A fixed "show start". Tests move `now` around it, so nothing depends on the real clock.
const showStart = new Date("2026-11-20T13:30:00.000Z");
const hoursBefore = (h: number) => new Date(showStart.getTime() - h * HOUR);

// YOUR POLICY (booking.constants.ts): 100% refund until 2 hours before the show, nothing after.
describe("cancellationOffer with the real policy (100% until 2 hours before)", () => {
  it("offers a full refund well before the show", () => {
    const offer = cancellationOffer(250000, showStart, hoursBefore(48));
    expect(offer).toMatchObject({
      allowed: true,
      refundPercent: 100,
      refundAmount: 250000,
    });
  });

  it("still allows cancelling at EXACTLY the deadline (2 hours before)", () => {
    // The rule is `msBefore >= 2 hours`, so the deadline moment itself still counts.
    const offer = cancellationOffer(250000, showStart, hoursBefore(2));
    expect(offer.allowed).toBe(true);
    expect(offer.refundAmount).toBe(250000);
  });

  it("closes 1 millisecond after the deadline", () => {
    const justLate = new Date(hoursBefore(2).getTime() + 1);
    const offer = cancellationOffer(250000, showStart, justLate);
    expect(offer).toMatchObject({
      allowed: false,
      refundPercent: 0,
      refundAmount: 0,
    });
  });

  it("is closed once the show has started", () => {
    const offer = cancellationOffer(
      250000,
      showStart,
      new Date(showStart.getTime() + HOUR),
    );
    expect(offer.allowed).toBe(false);
  });

  it("tells the customer the last moment they can cancel (closesAt)", () => {
    // closesAt is the same whether the offer is open or closed, so the page can always show it.
    const open = cancellationOffer(100, showStart, hoursBefore(10));
    const closed = cancellationOffer(100, showStart, hoursBefore(1));
    expect(open.closesAt).toEqual(hoursBefore(2));
    expect(closed.closesAt).toEqual(hoursBefore(2));
  });

  it("reports the number of hours the policy closes before the show", () => {
    expect(cancellationClosesHoursBefore()).toBe(2);
  });
});

// The real policy has ONE tier, so to test tiers (a 24h/100%, 2h/50% policy) we swap the policy
// file for a different one. HARD PART: `cancellationPolicy.ts` reads REFUND_TIERS when it is
// first loaded and Node remembers loaded modules. So for each test we (1) forget the loaded
// modules (vi.resetModules), (2) register a fake booking.constants (vi.doMock) and (3) load the
// policy again with a dynamic import. `doMock` (unlike `mock`) is not moved to the top of the file,
// which is what lets us choose the fake tiers per test.
describe("cancellationOffer with a tiered policy", () => {
  afterEach(() => {
    vi.doUnmock("./booking.constants");
    vi.resetModules();
  });

  async function loadWithTiers(
    tiers: { minHoursBefore: number; percent: number }[],
  ) {
    vi.resetModules();
    vi.doMock("./booking.constants", () => ({ REFUND_TIERS: tiers }));
    return import("./cancellationPolicy.js");
  }

  const tiers = [
    { minHoursBefore: 2, percent: 50 }, // listed in the WRONG order on purpose:
    { minHoursBefore: 24, percent: 100 }, // the function must sort them itself
  ];

  it("gives 100% far ahead, 50% in the middle, nothing at the end", async () => {
    const { cancellationOffer: offer } = await loadWithTiers(tiers);
    expect(offer(10000, showStart, hoursBefore(30)).refundPercent).toBe(100);
    expect(offer(10000, showStart, hoursBefore(24)).refundPercent).toBe(100); // boundary
    expect(offer(10000, showStart, hoursBefore(23)).refundPercent).toBe(50);
    expect(offer(10000, showStart, hoursBefore(2)).refundPercent).toBe(50); // boundary
    expect(offer(10000, showStart, hoursBefore(1)).allowed).toBe(false);
  });

  it("never invents half a cent: the refund is rounded DOWN", async () => {
    const { cancellationOffer: offer } = await loadWithTiers(tiers);
    // 50% of 1001 cents = 500.5 cents -> 500
    const result = offer(1001, showStart, hoursBefore(5));
    expect(result.refundPercent).toBe(50);
    expect(result.refundAmount).toBe(500);
    expect(Number.isInteger(result.refundAmount)).toBe(true);
  });

  it("uses the LAST tier's deadline as the closing time", async () => {
    const { cancellationOffer: offer, cancellationClosesHoursBefore: closes } =
      await loadWithTiers(tiers);
    expect(closes()).toBe(2);
    expect(offer(10000, showStart, hoursBefore(30)).closesAt).toEqual(
      hoursBefore(2),
    );
  });
});
