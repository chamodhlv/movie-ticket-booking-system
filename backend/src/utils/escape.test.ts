import { describe, expect, it } from "vitest";
import { escapeHtml } from "./escapeHtml";
import { escapeRegex } from "./escapeRegex";

describe("escapeHtml", () => {
  it("replaces the five special characters", () => {
    expect(escapeHtml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; &#39;");
  });

  it("escapes & FIRST, so it never double-escapes its own output", () => {
    // If & were replaced last, "<" -> "&lt;" -> "&amp;lt;" (wrong). Here "&lt;" typed by a user
    // must become "&amp;lt;" (the user's & is escaped) and a real "<" becomes "&lt;".
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
    expect(escapeHtml("<")).toBe("&lt;");
  });

  it("turns an attack into harmless visible text", () => {
    const attack = `<img src=x onerror="alert('hi')">`;
    const safe = escapeHtml(attack);
    expect(safe).not.toContain("<");
    expect(safe).not.toContain(">");
    expect(safe).not.toContain('"');
  });

  it("leaves normal text alone", () => {
    expect(escapeHtml("Dune: Part Two")).toBe("Dune: Part Two");
    expect(escapeHtml("")).toBe("");
  });
});

describe("escapeRegex", () => {
  it("makes special characters match as plain text", () => {
    const search = "Mr. (Bean)";
    const regex = new RegExp(escapeRegex(search), "i");
    expect(regex.test("mr. (bean)")).toBe(true);
    // Without escaping, "." would match any character and "(Bean)" would be a group:
    expect(regex.test("MrX Bean")).toBe(false);
  });

  it("escapes every regex metacharacter", () => {
    const all = ".*+?^${}()|[]\\";
    expect(new RegExp(`^${escapeRegex(all)}$`).test(all)).toBe(true);
  });

  it("does not crash on input that would be an invalid regex", () => {
    expect(() => new RegExp(escapeRegex("(unclosed"))).not.toThrow();
    expect(() => new RegExp(escapeRegex("[abc"))).not.toThrow();
  });
});
