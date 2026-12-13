//! User settings persisted as JSON in the app config directory.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppResult;

pub const EQ_BANDS: usize = 10;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EqualizerSettings {
    pub enabled: bool,
    pub preset: String,
    /// Pre-amplification in dB.
    pub preamp: f32,
    /// Gains in dB for the 31 Hz .. 16 kHz bands.
    pub gains: Vec<f32>,
    /// Extra bass shelf boost in dB.
    pub bass_boost: f32,
}

impl Default for EqualizerSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            preset: "flat".into(),
            preamp: 0.0,
            gains: vec![0.0; EQ_BANDS],
            bass_boost: 0.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AutoFlowSettings {
    // None includes all values, including ones discovered on future scans.
    pub genres: Option<Vec<String>>,
    pub albums: Option<Vec<String>>,
    pub artists: Option<Vec<String>>,
    pub artist_spacing: u32,
    pub album_spacing: u32,
    pub genre_spacing: u32,
    pub songs_to_generate: u32,
}

impl Default for AutoFlowSettings {
    fn default() -> Self {
        Self {
            genres: None,
            albums: None,
            artists: None,
            artist_spacing: 5,
            album_spacing: 0,
            genre_spacing: 0,
            songs_to_generate: 10,
        }
    }
}

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DarkTheme {
    Blackout,
    Blueprint,
    Velvet,
    Canopy,
    Ember,
    DeepCurrent,
    Phosphor,
    Moonstone,
    #[default]
    #[serde(other)]
    Material,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub music_folder: Option<String>,
    /// `system`, `light` or `dark`.
    pub theme_mode: String,
    pub dark_theme: DarkTheme,
    /// Material 3 seed colour (hex).
    pub accent_color: String,
    pub scan_on_startup: bool,
    pub resume_playback: bool,
    pub gapless: bool,
    pub volume: f32,
    pub equalizer: EqualizerSettings,
    pub auto_flow: AutoFlowSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            music_folder: None,
            theme_mode: "system".into(),
            dark_theme: DarkTheme::default(),
            accent_color: "#ff7a3d".into(),
            scan_on_startup: true,
            resume_playback: true,
            gapless: true,
            volume: 1.0,
            equalizer: EqualizerSettings::default(),
            auto_flow: AutoFlowSettings::default(),
        }
    }
}

impl Settings {
    pub fn sanitized(mut self) -> Self {
        self.equalizer.gains.resize(EQ_BANDS, 0.0);
        for g in &mut self.equalizer.gains {
            *g = g.clamp(-12.0, 12.0);
        }
        self.equalizer.preamp = self.equalizer.preamp.clamp(-12.0, 12.0);
        self.equalizer.bass_boost = self.equalizer.bass_boost.clamp(0.0, 12.0);
        self.volume = self.volume.clamp(0.0, 1.0);
        self.auto_flow.songs_to_generate = self.auto_flow.songs_to_generate.clamp(1, 100);
        if !matches!(self.theme_mode.as_str(), "system" | "light" | "dark") {
            self.theme_mode = "system".into();
        }
        self.music_folder = self.music_folder.filter(|f| !f.trim().is_empty());
        self
    }

    pub fn music_folder_path(&self) -> Option<PathBuf> {
        self.music_folder.as_ref().map(PathBuf::from)
    }
}

pub fn load(path: &Path) -> Settings {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Settings>(&s).ok())
        .unwrap_or_default()
        .sanitized()
}

pub fn save(path: &Path, settings: &Settings) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(path, serde_json::to_string_pretty(settings)?)?;
    Ok(())
}

/// Android's folder picker returns `content://` tree URIs. Convert the common external-storage
/// URIs into regular filesystem paths so the folder can be scanned directly.
pub fn normalize_folder(input: &str) -> String {
    let input = input.trim();
    const PREFIX: &str = "content://com.android.externalstorage.documents/tree/";
    let Some(rest) = input.strip_prefix(PREFIX) else {
        return input.to_string();
    };
    let decoded = percent_decode(rest.split("/document/").next().unwrap_or(rest));
    let (volume, rel) = decoded.split_once(':').unwrap_or((decoded.as_str(), ""));
    let base = if volume.eq_ignore_ascii_case("primary") {
        "/storage/emulated/0".to_string()
    } else {
        format!("/storage/{volume}")
    };
    if rel.is_empty() {
        base
    } else {
        format!("{base}/{}", rel.trim_matches('/'))
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let (Some(h), Some(l)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            )
        {
            out.push((h * 16 + l) as u8);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cfg").join("settings.json");
        assert_eq!(load(&path), Settings::default());
        let mut s = Settings::default();
        s.music_folder = Some("/music".into());
        s.dark_theme = DarkTheme::DeepCurrent;
        s.accent_color = "#713b9c".into();
        s.equalizer.gains = vec![20.0, -20.0];
        s.auto_flow.artists = Some(vec!["Selected artist".into()]);
        s.auto_flow.genres = Some(vec![]);
        let s = s.sanitized();
        assert_eq!(s.equalizer.gains.len(), EQ_BANDS);
        assert_eq!(s.equalizer.gains[0], 12.0);
        assert_eq!(s.equalizer.gains[1], -12.0);
        save(&path, &s).unwrap();
        assert_eq!(load(&path), s);
    }

    #[test]
    fn partial_json_uses_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        std::fs::write(&path, r#"{"themeMode":"dark","equalizer":{"enabled":true}}"#).unwrap();
        let s = load(&path);
        assert_eq!(s.theme_mode, "dark");
        assert_eq!(s.dark_theme, DarkTheme::Material);
        assert!(s.equalizer.enabled);
        assert_eq!(s.equalizer.gains.len(), EQ_BANDS);
        assert!(s.scan_on_startup);
        assert_eq!(s.auto_flow, AutoFlowSettings::default());
    }

    #[test]
    fn unknown_dark_theme_preserves_other_preferences() {
        let s: Settings = serde_json::from_str(
            r##"{"darkTheme":"retired","themeMode":"light","accentColor":"#718abc"}"##,
        ).unwrap();
        assert_eq!(s.dark_theme, DarkTheme::Material);
        assert_eq!(s.theme_mode, "light");
        assert_eq!(s.accent_color, "#718abc");
    }

    #[test]
    fn converts_android_tree_uris() {
        assert_eq!(
            normalize_folder("content://com.android.externalstorage.documents/tree/primary%3AMusic%2FMy%20Songs"),
            "/storage/emulated/0/Music/My Songs"
        );
        assert_eq!(
            normalize_folder("content://com.android.externalstorage.documents/tree/1234-ABCD%3A"),
            "/storage/1234-ABCD"
        );
        assert_eq!(normalize_folder("  C:\\Users\\me\\Music "), "C:\\Users\\me\\Music");
    }
}
