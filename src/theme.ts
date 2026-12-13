import {
  argbFromHex,
  hexFromArgb,
  Hct,
  MaterialDynamicColors as C,
  SchemeTonalSpot,
  TonalPalette,
} from "@material/material-color-utilities";
import { createTheme, type Theme } from "@mui/material/styles";
import { DARK_THEMES, type DarkThemeId } from "./darkThemes";

export interface M3Colors {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  surface: string;
  onSurface: string;
  onSurfaceVariant: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
}

declare module "@mui/material/styles" {
  interface Theme {
    m3: M3Colors;
  }
  interface ThemeOptions {
    m3?: M3Colors;
  }
}

/** Builds a Material 3 color scheme (tonal spot) from a seed color. */
export function m3Colors(seed: string, dark: boolean): M3Colors {
  let argb: number;
  try {
    argb = argbFromHex(/^#[0-9a-f]{6}$/i.test(seed) ? seed : "#ff7a3d");
  } catch {
    argb = argbFromHex("#ff7a3d");
  }
  const scheme = new SchemeTonalSpot(Hct.fromInt(argb), dark, 0);
  const get = (c: typeof C.primary) => hexFromArgb(c.getArgb(scheme));
  return {
    primary: get(C.primary),
    onPrimary: get(C.onPrimary),
    primaryContainer: get(C.primaryContainer),
    onPrimaryContainer: get(C.onPrimaryContainer),
    secondary: get(C.secondary),
    onSecondary: get(C.onSecondary),
    secondaryContainer: get(C.secondaryContainer),
    onSecondaryContainer: get(C.onSecondaryContainer),
    tertiary: get(C.tertiary),
    tertiaryContainer: get(C.tertiaryContainer),
    onTertiaryContainer: get(C.onTertiaryContainer),
    error: get(C.error),
    onError: get(C.onError),
    surface: get(C.surface),
    onSurface: get(C.onSurface),
    onSurfaceVariant: get(C.onSurfaceVariant),
    surfaceContainerLowest: get(C.surfaceContainerLowest),
    surfaceContainerLow: get(C.surfaceContainerLow),
    surfaceContainer: get(C.surfaceContainer),
    surfaceContainerHigh: get(C.surfaceContainerHigh),
    surfaceContainerHighest: get(C.surfaceContainerHighest),
    outline: get(C.outline),
    outlineVariant: get(C.outlineVariant),
    inverseSurface: get(C.inverseSurface),
    inverseOnSurface: get(C.inverseOnSurface),
  };
}

/** Maps an M3 scheme onto an MUI theme with M3 shapes, typography and component styles. */
export function buildTheme(seed: string, dark: boolean, darkTheme: DarkThemeId = "material"): Theme {
  const m3 = m3Colors(seed, dark);
  const preset = dark ? DARK_THEMES.find(({ id }) => id === darkTheme) : undefined;
  if (preset) {
    const palette = TonalPalette.fromInt(argbFromHex(preset.tint));
    const tone = (value: number) => hexFromArgb(palette.tone(value));
    const base = preset.baseTone;
    m3.surfaceContainerLowest = tone(Math.max(0, base - 3));
    m3.surface = tone(base);
    m3.surfaceContainerLow = tone(base + 3);
    m3.surfaceContainer = tone(base + 6);
    m3.surfaceContainerHigh = tone(base + 9);
    m3.surfaceContainerHighest = tone(base + 13);
    m3.onSurface = tone(93);
    m3.onSurfaceVariant = tone(80);
    m3.outline = tone(63);
    m3.outlineVariant = tone(34);
    m3.inverseSurface = tone(90);
    m3.inverseOnSurface = tone(18);
  }
  return createTheme({
    m3,
    palette: {
      mode: dark ? "dark" : "light",
      primary: { main: m3.primary, contrastText: m3.onPrimary },
      secondary: { main: m3.secondary, contrastText: m3.onSecondary },
      error: { main: m3.error, contrastText: m3.onError },
      background: { default: m3.surface, paper: m3.surfaceContainerLow },
      text: { primary: m3.onSurface, secondary: m3.onSurfaceVariant },
      divider: m3.outlineVariant,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: '"Roboto Flex", "Segoe UI Variable", "Segoe UI", Roboto, system-ui, sans-serif',
      h4: { fontWeight: 500, letterSpacing: 0 },
      h5: { fontWeight: 500 },
      h6: { fontWeight: 500 },
      button: { textTransform: "none", fontWeight: 500, letterSpacing: 0.1 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { backgroundColor: m3.surface, overscrollBehavior: "none" },
          ...(preset && { main: { backgroundImage: preset.backdrop } }),
          "*::-webkit-scrollbar": { width: 10, height: 10 },
          "*::-webkit-scrollbar-thumb": {
            backgroundColor: m3.outlineVariant,
            borderRadius: 8,
            border: `2px solid ${m3.surface}`,
          },
          "*::-webkit-scrollbar-track": { background: "transparent" },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 20, paddingInline: 20, minHeight: 40 } },
      },
      MuiFab: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            boxShadow: "none",
            backgroundColor: m3.primaryContainer,
            color: m3.onPrimaryContainer,
            "&:hover": { backgroundColor: m3.primaryContainer, filter: "brightness(0.96)" },
          },
        },
      },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            borderRadius: preset?.cardRadius ?? 16,
            backgroundColor: preset ? m3.surfaceContainer : m3.surfaceContainerLow,
            ...(preset && { border: `1px solid ${m3.outlineVariant}` }),
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 28, backgroundColor: m3.surfaceContainerHigh },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: { borderRadius: 4, backgroundColor: m3.surfaceContainer },
        },
      },
      MuiChip: { styleOverrides: { root: { borderRadius: 8 } } },
      MuiListItemButton: { styleOverrides: { root: { borderRadius: 12 } } },
      MuiTextField: { defaultProps: { variant: "outlined" } },
      MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 4 } } },
      MuiSwitch: {
        styleOverrides: {
          root: { width: 64, height: 40, padding: 6 },
          switchBase: {
            padding: 10,
            "&.Mui-checked": { transform: "translateX(24px)", color: m3.onPrimary },
            "&.Mui-checked + .MuiSwitch-track": { backgroundColor: m3.primary, opacity: 1 },
          },
          thumb: { width: 20, height: 20, boxShadow: "none" },
          track: {
            borderRadius: 16,
            backgroundColor: m3.surfaceContainerHighest,
            border: `2px solid ${m3.outline}`,
            opacity: 1,
          },
        },
      },
      MuiSlider: {
        styleOverrides: {
          rail: { backgroundColor: m3.secondaryContainer, opacity: 1 },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: { backgroundColor: m3.inverseSurface, color: m3.inverseOnSurface, borderRadius: 4 },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: { backgroundColor: m3.inverseSurface, color: m3.inverseOnSurface, borderRadius: 4 },
        },
      },
    },
  });
}
