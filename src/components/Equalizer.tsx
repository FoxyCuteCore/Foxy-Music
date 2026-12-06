import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import { Box, Button, Chip, Slider, Stack, Switch, Typography, useTheme } from "@mui/material";
import type { EqualizerSettings } from "../api";
import {
  EQ_FREQUENCIES,
  EQ_MAX_GAIN,
  EQ_MIN_GAIN,
  EQ_PRESETS,
  formatFrequency,
  matchPreset,
  presetGains,
} from "../audio/equalizer";

interface Props {
  value: EqualizerSettings;
  onChange: (v: EqualizerSettings) => void;
}

/** 10-band graphic equalizer with presets, preamp and bass boost. */
export default function Equalizer({ value, onChange }: Props) {
  const theme = useTheme();
  const set = (patch: Partial<EqualizerSettings>) => onChange({ ...value, ...patch });
  const setGain = (i: number, g: number) => {
    const gains = value.gains.slice();
    gains[i] = g;
    set({ gains, preset: matchPreset(gains) });
  };
  const disabled = !value.enabled;

  // Build a smooth SVG curve through the band gains for a modern visual.
  const w = 1000;
  const h = 120;
  const pts = value.gains.map((g, i) => [
    (i / (EQ_FREQUENCIES.length - 1)) * w,
    h / 2 - (g / EQ_MAX_GAIN) * (h / 2 - 8),
  ]);
  const d = pts.reduce((acc, [x, y], i) => {
    if (i === 0) return `M ${x} ${y}`;
    const [px, py] = pts[i - 1];
    const cx = (px + x) / 2;
    return `${acc} C ${cx} ${py}, ${cx} ${y}, ${x} ${y}`;
  }, "");

  return (
    <Box sx={{ opacity: disabled ? 0.6 : 1, transition: "opacity .2s" }}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="subtitle1">Equalizer</Typography>
          <Typography variant="body2" color="text.secondary">
            Shape the sound with a 10-band EQ
          </Typography>
        </Box>
        <Switch checked={value.enabled} onChange={(e) => set({ enabled: e.target.checked })} slotProps={{ input: { "aria-label": "Enable equalizer" } }} />
      </Stack>

      <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mb: 2 }}>
        {EQ_PRESETS.map((p) => (
          <Chip
            key={p.id}
            label={p.name}
            disabled={disabled}
            variant={value.preset === p.id ? "filled" : "outlined"}
            color={value.preset === p.id ? "secondary" : "default"}
            onClick={() => set({ preset: p.id, gains: presetGains(p.id) ?? value.gains })}
            sx={value.preset === p.id ? { bgcolor: theme.m3.secondaryContainer, color: theme.m3.onSecondaryContainer } : undefined}
          />
        ))}
        {value.preset === "custom" && <Chip label="Custom" color="secondary" sx={{ bgcolor: theme.m3.secondaryContainer, color: theme.m3.onSecondaryContainer }} />}
      </Stack>

      <Box sx={{ position: "relative", bgcolor: theme.m3.surfaceContainerHighest, borderRadius: 6, p: { xs: 1.5, sm: 3 }, overflow: "hidden" }}>
        <Box component="svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" sx={{ position: "absolute", left: { xs: 12, sm: 24 }, right: { xs: 12, sm: 24 }, top: 24, width: { xs: "calc(100% - 24px)", sm: "calc(100% - 48px)" }, height: 180, pointerEvents: "none", opacity: 0.35 }}>
          <path d={`${d} L ${w} ${h} L 0 ${h} Z`} fill={theme.m3.primary} opacity={0.25} />
          <path d={d} fill="none" stroke={theme.m3.primary} strokeWidth={4} vectorEffect="non-scaling-stroke" />
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: `repeat(${EQ_FREQUENCIES.length}, 1fr)`, position: "relative" }}>
          {EQ_FREQUENCIES.map((f, i) => (
            <Stack key={f} sx={{ alignItems: "center", gap: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                {value.gains[i] > 0 ? "+" : ""}
                {value.gains[i].toFixed(0)}
              </Typography>
              <Slider
                orientation="vertical"
                aria-label={`${formatFrequency(f)}Hz`}
                min={EQ_MIN_GAIN}
                max={EQ_MAX_GAIN}
                step={0.5}
                value={value.gains[i] ?? 0}
                track={false}
                disabled={disabled}
                onChange={(_, v) => setGain(i, v as number)}
                sx={{
                  height: 180,
                  "& .MuiSlider-thumb": { width: 22, height: 22 },
                  "& .MuiSlider-rail": { width: 12, borderRadius: 6 },
                }}
              />
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {formatFrequency(f)}
              </Typography>
            </Stack>
          ))}
        </Box>
      </Box>

      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: { xs: 1, sm: 4 }, mt: 3 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="body2" gutterBottom>
            Preamp: {value.preamp > 0 ? "+" : ""}
            {value.preamp.toFixed(1)} dB
          </Typography>
          <Slider aria-label="Preamp" min={EQ_MIN_GAIN} max={EQ_MAX_GAIN} step={0.5} value={value.preamp} disabled={disabled} onChange={(_, v) => set({ preamp: v as number })} />
        </Box>
        <Box sx={{ flex: 1 }}>
          <Typography variant="body2" gutterBottom>
            Bass boost: {value.bassBoost.toFixed(1)} dB
          </Typography>
          <Slider aria-label="Bass boost" min={0} max={12} step={0.5} value={value.bassBoost} disabled={disabled} onChange={(_, v) => set({ bassBoost: v as number })} />
        </Box>
      </Stack>
      <Button
        startIcon={<RestartAltRounded />}
        disabled={disabled}
        onClick={() => set({ preset: "flat", gains: Array(EQ_FREQUENCIES.length).fill(0), preamp: 0, bassBoost: 0 })}
      >
        Reset
      </Button>
    </Box>
  );
}
