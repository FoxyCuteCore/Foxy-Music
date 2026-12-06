import AlbumRounded from "@mui/icons-material/AlbumRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import { InputAdornment, TextField } from "@mui/material";
import { useDeferredValue, useState } from "react";
import { api } from "../api";
import AlbumGrid from "../components/AlbumGrid";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import NoLibrary from "../components/NoLibrary";
import PageHeader from "../components/PageHeader";
import { useApp, useLibraryData } from "../context/AppContext";
import { plural } from "../utils/format";

export default function AlbumsPage() {
  const { settings } = useApp();
  const [filter, setFilter] = useState("");
  const search = useDeferredValue(filter.trim());
  const { data: albums, loading } = useLibraryData(() => api.getAlbums(search || undefined), [search]);
  if (settings && !settings.musicFolder) return <NoLibrary />;
  return (
    <>
      <PageHeader title="Albums" subtitle={albums ? plural(albums.length, "album") : undefined} />
      <TextField
        size="small"
        fullWidth
        placeholder="Filter albums or artists"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        sx={{ mb: 2, "& .MuiOutlinedInput-root": { borderRadius: 7 } }}
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
      />
      {loading && !albums ? (
        <LoadingState />
      ) : albums?.length ? (
        <AlbumGrid albums={albums} />
      ) : (
        <EmptyState icon={AlbumRounded} title="No albums found" />
      )}
    </>
  );
}
