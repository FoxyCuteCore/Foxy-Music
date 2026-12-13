import CheckRounded from "@mui/icons-material/CheckRounded";
import CheckBoxRounded from "@mui/icons-material/CheckBoxRounded";
import DarkModeRounded from "@mui/icons-material/DarkModeRounded";
import FolderOpenRounded from "@mui/icons-material/FolderOpenRounded";
import LightModeRounded from "@mui/icons-material/LightModeRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded";
import SyncRounded from "@mui/icons-material/SyncRounded";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Box,
  Button,
  ButtonBase,
  Card,
  CardContent,
  Divider,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from "@mui/material";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { Settings, ThemeMode } from "../api";
import Equalizer from "../components/Equalizer";
import LoadingState from "../components/LoadingState";
import PageHeader from "../components/PageHeader";
import { useApp } from "../context/AppContext";
import { DARK_THEMES, type DarkThemeId } from "../darkThemes";

const ACCENTS = ["#ff7a3d", "#e8435a", "#d0468e", "#8e5cd9", "#4c6fdc", "#2196c4", "#00a383", "#5c9e31", "#c9a100", "#7d7d7d"];

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <Card id={id} sx={{ mb: 2, scrollMarginTop: 16 }}>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="overline" color="primary" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {children}
      </CardContent>
    </Card>
  );
}

function ToggleRow({ title, subtitle, checked, onChange }: { title: string; subtitle: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <ListItem disableGutters secondaryAction={<Switch edge="end" checked={checked} onChange={(e) => onChange(e.target.checked)} slotProps={{ input: { "aria-label": title } }} />}>
      <ListItemText primary={title} secondary={subtitle} sx={{ pr: 8 }} />
    </ListItem>
  );
}

const batteryStatus = {
  restricted: "Android restricts background activity. This can interrupt playback.",
  optimized: "Battery usage is optimized, not unrestricted. Android may limit background playback.",
  exempt: "Unrestricted battery usage is enabled.",
  unavailable: "Open Android Settings, then Apps, Foxy Music and Battery to check background usage.",
  "open-failed": "Could not open battery settings. Open Android Settings, then Apps, Foxy Music and Battery.",
};

export function BackgroundBattery() {
  const channel = window.FoxyMusicBattery;
  const [status, setStatus] = useState<keyof typeof batteryStatus | null>(channel ? null : "unavailable");
  const check = () => {
    channel?.postMessage("check-and-open");
  };

  useEffect(() => {
    if (!channel) return;
    channel.onmessage = ({ data }) => {
      if (data === "restricted" || data === "optimized" || data === "exempt" || data === "unavailable" || data === "open-failed") {
        setStatus(data);
      }
    };
    channel.postMessage("check");
    return () => {
      channel.onmessage = null;
      channel.postMessage("disconnect");
    };
  }, [channel]);

  return (
    <>
      <Divider sx={{ my: 2 }} />
      <Typography variant="subtitle1">Background battery usage</Typography>
      <Typography variant="body2" color="text.secondary" role="status">
        {status ? batteryStatus[status] : "Checking battery settings…"}
      </Typography>
      {channel && (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Check battery usage to open Android's battery settings if needed, then choose Unrestricted
            or allow background usage. If App info opens, select Battery. This can use more battery.
          </Typography>
          <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mt: 1.5 }}>
            <Button
              variant="outlined"
              color={status === "exempt" ? "success" : "primary"}
              startIcon={status === "exempt" ? <CheckBoxRounded /> : <RefreshRounded />}
              onClick={check}
            >
              {status === "exempt" ? "Battery usage unrestricted" : "Check battery usage"}
            </Button>
            <Button onClick={() => channel.postMessage("open")}>Open battery settings</Button>
          </Stack>
        </>
      )}
    </>
  );
}

export default function SettingsPage() {
  const theme = useTheme();
  const { hash } = useLocation();
  const { settings, appInfo, updateSettings, setMusicFolder, rescan, scanning, scanProgress, notify } = useApp();
  const [manualPath, setManualPath] = useState("");

  useEffect(() => {
    if (settings) setManualPath(settings.musicFolder ?? appInfo?.defaultMusicFolder ?? "");
  }, [settings?.musicFolder, appInfo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (hash && settings) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [hash, !!settings]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings) return <LoadingState />;
  const patch = (p: Partial<Settings>) => updateSettings(p);

  const pickFolder = async () => {
    try {
      const dir = await open({ directory: true, multiple: false, defaultPath: settings.musicFolder ?? appInfo?.defaultMusicFolder ?? undefined, title: "Choose your music folder" });
      if (typeof dir === "string") await setMusicFolder(dir);
    } catch (e) {
      notify(`Folder picker unavailable: ${String(e)}. Enter the path manually instead.`, "warning");
    }
  };

  return (
    <>
      <PageHeader title="Settings" />

      <Section title="Library">
        <Typography variant="subtitle1" sx={{ mt: 1 }}>
          Music folder
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all", mb: 2 }}>
          {settings.musicFolder ?? "Not set – choose the folder that contains your music."}
        </Typography>
        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mb: 2 }}>
          <Button variant="contained" startIcon={<FolderOpenRounded />} onClick={pickFolder} disabled={scanning}>
            Choose folder
          </Button>
          <Button variant="outlined" startIcon={<RefreshRounded />} onClick={() => rescan()} disabled={scanning || !settings.musicFolder}>
            Rescan
          </Button>
          <Button startIcon={<SyncRounded />} onClick={() => rescan(true)} disabled={scanning || !settings.musicFolder}>
            Full rescan
          </Button>
        </Stack>
        {scanning && (
          <Box sx={{ mb: 2 }}>
            <LinearProgress
              variant={scanProgress?.total ? "determinate" : "indeterminate"}
              value={scanProgress?.total ? (scanProgress.processed / scanProgress.total) * 100 : undefined}
              sx={{ borderRadius: 2, height: 6 }}
            />
            <Typography variant="caption" color="text.secondary" noWrap component="div" sx={{ mt: 0.5 }}>
              {scanProgress ? `${scanProgress.processed} / ${scanProgress.total} · ${scanProgress.current}` : "Looking for music…"}
            </Typography>
          </Box>
        )}
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1 }}>
          <TextField
            size="small"
            fullWidth
            label="Or enter a folder path"
            placeholder={appInfo?.isMobile ? "/storage/emulated/0/Music" : "C:\\Users\\you\\Music"}
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
          />
          <Button variant="outlined" onClick={() => manualPath.trim() && setMusicFolder(manualPath.trim())} disabled={!manualPath.trim() || scanning}>
            Use path
          </Button>
        </Stack>
        <Divider sx={{ my: 2 }} />
        <List disablePadding>
          <ToggleRow title="Scan on startup" subtitle="Look for new, changed and deleted files when the app starts" checked={settings.scanOnStartup} onChange={(v) => patch({ scanOnStartup: v })} />
        </List>
      </Section>

      <Section title="Appearance">
        <Typography variant="subtitle1" sx={{ mt: 1, mb: 1 }}>
          Appearance mode
        </Typography>
        <ToggleButtonGroup
          exclusive
          aria-label="Appearance mode"
          value={settings.themeMode}
          onChange={(_, v: ThemeMode | null) => v && patch({ themeMode: v })}
          sx={{ mb: 3, "& .MuiToggleButton-root": { px: 2, borderRadius: 5, gap: 1 }, "& .Mui-selected": { bgcolor: `${theme.m3.secondaryContainer} !important`, color: `${theme.m3.onSecondaryContainer} !important` } }}
        >
          <ToggleButton value="system"><SettingsBrightnessRounded fontSize="small" />System</ToggleButton>
          <ToggleButton value="light"><LightModeRounded fontSize="small" />Light</ToggleButton>
          <ToggleButton value="dark"><DarkModeRounded fontSize="small" />Dark</ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ mb: 3 }}>
          <TextField
            select
            id="dark-theme"
            label="Dark theme"
            size="small"
            value={settings.darkTheme}
            onChange={(e) => patch({ darkTheme: e.target.value as DarkThemeId })}
            helperText={theme.palette.mode === "dark"
              ? "Changes the background and panels, not your accent color."
              : "Used in Dark mode and when System switches to dark. Your accent stays the same."}
            sx={{ width: "100%", maxWidth: 420 }}
          >
            <MenuItem value="material">Material (original)</MenuItem>
            {DARK_THEMES.map(({ id, name, description }) => (
              <MenuItem key={id} value={id}>
                <Box>
                  {name}
                  <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", whiteSpace: "normal" }}>
                    {description}
                  </Typography>
                </Box>
              </MenuItem>
            ))}
          </TextField>
        </Box>
        <Typography variant="subtitle1" sx={{ mb: 1 }}>
          Accent color
        </Typography>
        <Stack direction="row" sx={{ gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
          {ACCENTS.map((c) => {
            const selected = settings.accentColor.toLowerCase() === c;
            return (
              <ButtonBase
                key={c}
                aria-label={`Accent ${c}`}
                aria-pressed={selected}
                onClick={() => patch({ accentColor: c })}
                sx={{ width: 44, height: 44, borderRadius: "50%", bgcolor: c, color: "#fff", outline: selected ? `3px solid ${theme.m3.onSurface}` : "none", outlineOffset: 2 }}
              >
                {selected && <CheckRounded />}
              </ButtonBase>
            );
          })}
          <Box
            component="input"
            type="color"
            aria-label="Custom accent color"
            value={settings.accentColor}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => patch({ accentColor: e.target.value })}
            sx={{ width: 44, height: 44, p: 0, border: "none", borderRadius: "50%", bgcolor: "transparent", cursor: "pointer" }}
          />
        </Stack>
      </Section>

      <Section title="Playback">
        <List disablePadding>
          <ToggleRow title="Resume playback" subtitle="Restore the queue and position when the app starts" checked={settings.resumePlayback} onChange={(v) => patch({ resumePlayback: v })} />
          <ToggleRow title="Gapless playback" subtitle="Preload the next song for smoother transitions" checked={settings.gapless} onChange={(v) => patch({ gapless: v })} />
        </List>
        {appInfo?.platform === "android" && <BackgroundBattery />}
      </Section>

      <Section id="equalizer" title="Sound">
        <Box sx={{ mt: 1 }}>
          <Equalizer value={settings.equalizer} onChange={(equalizer) => patch({ equalizer })} />
        </Box>
      </Section>

      <Section title="About">
        <Typography variant="body1" sx={{ mt: 1 }}>
          Foxy Music {appInfo?.version}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {appInfo ? `Running on ${appInfo.platform}` : ""} · Licensed under GPL-3.0
        </Typography>
      </Section>
    </>
  );
}
