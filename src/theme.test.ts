import { describe, expect, it } from "vitest";
import { buildTheme, m3Colors } from "./theme";

describe("m3 theme", () => {
  it("generates light and dark schemes from a seed", () => {
    const light = m3Colors("#ff7a3d", false);
    const dark = m3Colors("#ff7a3d", true);
    expect(light.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(light.surface).not.toBe(dark.surface);
  });

  it("falls back for invalid seeds", () => {
    expect(m3Colors("not-a-color", false)).toEqual(m3Colors("#ff7a3d", false));
  });

  it("maps to an MUI theme", () => {
    const t = buildTheme("#4c6fdc", true);
    expect(t.palette.mode).toBe("dark");
    expect(t.palette.primary.main).toBe(t.m3.primary);
  });
});
