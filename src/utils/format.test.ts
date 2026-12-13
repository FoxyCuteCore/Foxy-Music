import { describe, expect, it } from "vitest";
import { collectionName, decodeKey, encodeKey, formatBytes, formatDuration, formatTotalDuration, plural, shuffled } from "./format";
import { albumRoute, artistRoute } from "./routes";

describe("format", () => {
  it("title cases external collection names without losing punctuation", () => {
    expect(collectionName("  dON'T STOP (ÉLECTRO-POP/R&B) ")).toBe("Don't Stop (Électro-Pop/R&B)");
    expect(collectionName("")).toBe("");
  });

  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65.9)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(Number.NaN)).toBe("0:00");
    expect(formatTotalDuration(59 * 60)).toBe("59 min");
    expect(formatTotalDuration(125 * 60)).toBe("2 hr 5 min");
  });

  it("formats sizes and plurals", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(plural(1, "song")).toBe("1 song");
    expect(plural(2, "entry", "entries")).toBe("2 entries");
  });

  it("shuffles without losing items", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    expect(shuffled(items).sort((a, b) => a - b)).toEqual(items);
  });

  it("round-trips route keys with special characters", () => {
    const name = "AC/DC: Back in Black #1 100%";
    expect(decodeKey(encodeKey(name))).toBe(name);
    expect(albumRoute("A/B", "C?D")).toBe("/albums/C%3FD/A%2FB");
    expect(artistRoute("AC/DC")).toBe("/artists/AC%2FDC");
  });
});
