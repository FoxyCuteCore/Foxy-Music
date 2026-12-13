import { getContrastRatio } from "@mui/material/styles";
import { describe, expect, it } from "vitest";
import { DARK_THEMES } from "./darkThemes";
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

  it("gives each preset distinct dark surfaces with legible text", () => {
    const surfaces = new Set<string>();
    for (const { id } of DARK_THEMES) {
      const { m3, palette } = buildTheme("#7059b8", true, id);
      surfaces.add(palette.background.default);
      for (const surface of [m3.surface, m3.surfaceContainer, m3.surfaceContainerHighest]) {
        for (const foreground of [m3.primary, m3.onSurface, m3.onSurfaceVariant]) {
          expect(getContrastRatio(foreground, surface), `${id}: ${foreground} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    expect(surfaces.size).toBe(8);
  });

  it("keeps accent roles seed-driven and dark presets out of light mode", () => {
    for (const seed of ["#ff7a3d", "#1256ab"]) {
      const material = m3Colors(seed, true);
      const light = m3Colors(seed, false);
      for (const { id } of DARK_THEMES) {
        const { m3 } = buildTheme(seed, true, id);
        for (const role of ["primary", "onPrimary", "primaryContainer", "onPrimaryContainer",
          "secondary", "onSecondary", "secondaryContainer", "onSecondaryContainer",
          "tertiary", "tertiaryContainer", "onTertiaryContainer", "error", "onError"] as const) {
          expect(m3[role]).toBe(material[role]);
        }
        expect(buildTheme(seed, false, id).m3).toEqual(light);
      }
    }
  });
});
