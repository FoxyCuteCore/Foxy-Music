import { describe, expect, it } from "vitest";
import { clampGain, EQ_FREQUENCIES, EQ_PRESETS, formatFrequency, matchPreset, presetGains } from "./equalizer";

describe("equalizer", () => {
  it("has a gain for every band in every preset", () => {
    for (const p of EQ_PRESETS) expect(p.gains).toHaveLength(EQ_FREQUENCIES.length);
  });

  it("matches presets and falls back to custom", () => {
    expect(matchPreset(presetGains("rock")!)).toBe("rock");
    expect(matchPreset([0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe("flat");
    expect(matchPreset([1, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe("custom");
  });

  it("returns copies of preset gains", () => {
    const g = presetGains("flat")!;
    g[0] = 5;
    expect(presetGains("flat")![0]).toBe(0);
    expect(presetGains("nope")).toBeUndefined();
  });

  it("clamps gains", () => {
    expect(clampGain(40)).toBe(12);
    expect(clampGain(-40)).toBe(-12);
    expect(clampGain(Number.NaN)).toBe(0);
  });

  it("formats frequencies", () => {
    expect(formatFrequency(31)).toBe("31");
    expect(formatFrequency(16000)).toBe("16k");
  });
});
