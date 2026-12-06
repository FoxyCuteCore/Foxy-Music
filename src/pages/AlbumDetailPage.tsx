import { useParams } from "react-router-dom";
import { api } from "../api";
import LoadingState from "../components/LoadingState";
import SongList from "../components/SongList";
import { useLibraryData } from "../context/AppContext";
import { decodeKey, formatTotalDuration, plural } from "../utils/format";
import CollectionHeader from "./CollectionHeader";

export default function AlbumDetailPage() {
  const params = useParams();
  const artist = decodeKey(params.artist);
  const album = decodeKey(params.album);
  const { data: songs } = useLibraryData(() => api.getAlbumSongs(album, artist), [album, artist]);
  if (!songs) return <LoadingState />;
  const year = songs.find((s) => s.year)?.year;
  const total = songs.reduce((a, s) => a + s.duration, 0);
  return (
    <>
      <CollectionHeader
        kind="Album"
        title={album}
        subtitle={[artist, year, plural(songs.length, "song"), formatTotalDuration(total)].filter(Boolean).join(" • ")}
        cover={songs.find((s) => s.coverPath)?.coverPath}
        songs={songs}
      />
      <SongList songs={songs} trackNumbers />
    </>
  );
}
