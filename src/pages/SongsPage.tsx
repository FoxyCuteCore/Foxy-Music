import LibraryMusicRounded from "@mui/icons-material/LibraryMusicRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import ShuffleRounded from "@mui/icons-material/ShuffleRounded";
import SortRounded from "@mui/icons-material/SortRounded";
import { Button, InputAdornment, MenuItem, Stack, TextField } from "@mui/material";
import { useDeferredValue, useState } from "react";
import { api, type SongSort } from "../api";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import NoLibrary from "../components/NoLibrary";
import PageHeader from "../components/PageHeader";
import SongList from "../components/SongList";
import { useApp, useLibraryData } from "../context/AppContext";
import { usePlayer } from "../context/PlayerContext";
import { formatTotalDuration, plural } from "../utils/format";

const SORTS: { value: SongSort; label: string }[] = [
  { value: "title", label: "Title" },
  { value: "artist", label: "Artist" },
  { value: "album", label: "Album" },
  { value: "added", label: "Date added" },
  { value: "year", label: "Year" },
  { value: "duration", label: "Duration" },
  { value: "plays", label: "Most played" },
];

export default function SongsPage() {
  const { settings } = useApp();
  const { playSongs } = usePlayer();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<SongSort>(() => (localStorage.getItem("foxy-music:songSort") as SongSort) || "title");
  const search = useDeferredValue(filter.trim());
  const { data: songs, loading } = useLibraryData(() => api.getSongs({ search, sort }), [search, sort]);

  if (settings && !settings.musicFolder) return <NoLibrary />;

  const total = songs?.reduce((acc, s) => acc + s.duration, 0) ?? 0;
  return (
    <>
      <PageHeader
        title="Songs"
        subtitle={songs ? `${plural(songs.length, "song")} • ${formatTotalDuration(total)}` : undefined}
        actions={
          <>
            <Button variant="contained" startIcon={<PlayArrowRounded />} disabled={!songs?.length} onClick={() => songs && playSongs(songs)}>
              Play
            </Button>
            <Button
              variant="outlined"
              startIcon={<ShuffleRounded />}
              disabled={!songs?.length}
              onClick={() => songs && playSongs(songs, 0, { shuffle: true })}
            >
              Shuffle
            </Button>
          </>
        }
      />
      <Stack direction="row" sx={{ gap: 1.5, mb: 2 }}>
        <TextField
          size="small"
          placeholder="Filter songs"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          sx={{ flex: 1, "& .MuiOutlinedInput-root": { borderRadius: 7 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
        <TextField
          select
          size="small"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SongSort);
            localStorage.setItem("foxy-music:songSort", e.target.value);
          }}
          sx={{ width: { xs: 140, sm: 180 }, "& .MuiOutlinedInput-root": { borderRadius: 7 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SortRounded /></InputAdornment> } }}
        >
          {SORTS.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {loading && !songs ? (
        <LoadingState />
      ) : songs?.length ? (
        <SongList songs={songs} />
      ) : (
        <EmptyState icon={LibraryMusicRounded} title={search ? "No matching songs" : "No songs yet"} />
      )}
    </>
  );
}
