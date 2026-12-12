import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, Checkbox,
  FormControlLabel, FormGroup, Stack, TextField, Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import type { AutoFlowSettings } from "../api";
import LoadingState from "../components/LoadingState";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { usePlayer } from "../context/PlayerContext";
import { flowOptions, flowSelection, type FlowFilter, type FlowOption } from "../utils/autoFlow";
import { plural } from "../utils/format";

function FilterSection({ field, title, options, selected, onChange }: {
  field: FlowFilter; title: string; options: FlowOption[]; selected: string[] | null; onChange: (value: string[] | null) => void;
}) {
  const keys = useMemo(() => flowSelection(field, selected), [field, selected]);
  const count = keys === null ? options.length : options.filter((o) => keys.has(o.key)).length;
  const all = count === options.length;

  function toggle(key: string) {
    const next = new Set(keys ?? options.map((o) => o.key));
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(options.every((o) => next.has(o.key)) ? null : [...next]);
  }

  return (
    <Accordion disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>
        <Typography sx={{ flex: 1 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mr: 1 }}>
          {all ? "All" : count} of {options.length}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <FormControlLabel label={`All ${title.toLowerCase()}s`} control={
          <Checkbox checked={all && !!options.length} disabled={!options.length} indeterminate={!all && count > 0}
            onChange={() => onChange(all ? [] : null)} />
        } />
        <FormGroup sx={{ maxHeight: 280, overflowY: "auto", flexWrap: "nowrap", pl: 2 }}>
          {options.map(({ key, label }) => (
            <FormControlLabel key={key} label={label} control={
              <Checkbox checked={keys === null || keys.has(key)} onChange={() => toggle(key)} />
            } />
          ))}
        </FormGroup>
      </AccordionDetails>
    </Accordion>
  );
}

function NumberSetting({ label, value, min = 0, max = 4294967295, onChange }: {
  label: string; value: number; min?: number; max?: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const n = Number(draft);
  const valid = draft.trim() !== "" && Number.isInteger(n) && n >= min && n <= max;
  return (
    <TextField
      type="number" label={label} size="small" value={draft} error={!valid}
      helperText={!valid ? `Enter a whole number from ${min} to ${max}.` : undefined}
      slotProps={{ htmlInput: { min, max, step: 1 } }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (valid && n !== value) onChange(n); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.querySelector("input")?.blur(); }}
    />
  );
}

export default function AutoFlowPage() {
  const { settings, updateSettings } = useApp();
  const { autoFlow, queue, index } = usePlayer();
  const options = useMemo(() => flowOptions(autoFlow.library ?? []), [autoFlow.library]);
  if (!settings) return <LoadingState />;
  const config = settings.autoFlow;
  const patch = (change: Partial<AutoFlowSettings>) => updateSettings({ autoFlow: { ...config, ...change } });
  const upcoming = queue.length - index - 1;

  return (
    <>
      <PageHeader title="Auto Flow" subtitle="Keep your queue topped up with songs from your library."
        actions={<Button variant="contained" disabled={!autoFlow.enabled && (!autoFlow.matches || autoFlow.loading || !!autoFlow.error)}
          onClick={autoFlow.enabled ? autoFlow.stop : autoFlow.start}>
          {autoFlow.enabled ? "Stop Auto Flow" : "Start Auto Flow"}
        </Button>}
      />
      {autoFlow.error ? (
        <Alert severity="error" action={<Button onClick={autoFlow.reload}>Retry</Button>}>{autoFlow.error}</Alert>
      ) : autoFlow.loading ? <LoadingState /> : (
        <>
          <Typography variant="body2" sx={{ mb: 2 }} role="status">
            {plural(autoFlow.matches, "matching song")}. {autoFlow.enabled
              ? "Changes apply to songs added next."
              : "Starting Auto Flow replaces your queue and plays the first matching track."}
          </Typography>
          {autoFlow.enabled && index >= 0 && upcoming < config.songsToGenerate && (
            <Alert severity="info" sx={{ mb: 2 }}>No more songs fit the current rules. Include more music or reduce the spacing to fill the queue.</Alert>
          )}
          {(["genres", "albums", "artists"] as const).map((field) => (
            <FilterSection key={field} field={field} title={{ genres: "Genre", albums: "Album", artists: "Artist" }[field]}
              options={options[field]} selected={config[field]} onChange={(v) => patch({ [field]: v })} />
          ))}
        </>
      )}
      <Card sx={{ mt: 2 }}>
        <CardContent>
          <Typography component="h2" variant="h6">Settings</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Spacing is the minimum number of intervening songs before the same artist, album, or genre can repeat. Use 0 for no spacing.
          </Typography>
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))" }}>
            {(["artistSpacing", "albumSpacing", "genreSpacing"] as const).map((field) => (
              <NumberSetting key={field} label={{ artistSpacing: "Artist Spacing", albumSpacing: "Album Spacing", genreSpacing: "Genre Spacing" }[field]}
                value={config[field]} onChange={(n) => patch({ [field]: n })} />
            ))}
          </Box>
          <Stack sx={{ mt: 3, gap: 1 }}>
            <NumberSetting label="Songs to Generate" value={config.songsToGenerate} min={1} max={100} onChange={(n) => patch({ songsToGenerate: n })} />
            <Typography variant="body2" color="text.secondary">How many upcoming songs to keep after the current track (1–100).</Typography>
          </Stack>
        </CardContent>
      </Card>
    </>
  );
}
