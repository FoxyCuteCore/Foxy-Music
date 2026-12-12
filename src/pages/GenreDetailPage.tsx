import CategoryRounded from "@mui/icons-material/CategoryRounded";
import { useParams } from "react-router-dom";
import { api } from "../api";
import LoadingState from "../components/LoadingState";
import SongList from "../components/SongList";
import { useLibraryData } from "../context/AppContext";
import { collectionName, formatTotalDuration, plural } from "../utils/format";
import CollectionHeader from "./CollectionHeader";

export default function GenreDetailPage() {
  const { genre = "" } = useParams();
  const { data: songs } = useLibraryData(() => api.getGenreSongs(genre), [genre]);
  if (!songs) return <LoadingState />;
  const total = songs.reduce((a, s) => a + s.duration, 0);
  return (
    <>
      <CollectionHeader
        kind="Genre"
        title={songs[0]?.genre ?? collectionName(genre)}
        subtitle={`${plural(songs.length, "song")} • ${formatTotalDuration(total)}`}
        cover={songs.find((s) => s.coverPath)?.coverPath}
        icon={CategoryRounded}
        songs={songs}
      />
      <SongList songs={songs} />
    </>
  );
}
