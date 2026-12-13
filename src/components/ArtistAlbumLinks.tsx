import { Link } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import type { Song } from "../api";
import { albumRoute, artistRoute } from "../utils/routes";

interface Props {
  song: Pick<Song, "artist" | "album" | "albumArtist">;
  /** Runs when a link is followed, e.g. to dismiss the full-screen player. */
  onNavigate?: () => void;
}

/** "Artist • Album" where each name opens its own page. */
export default function ArtistAlbumLinks({ song, onNavigate }: Props) {
  const link = (to: string, label: string) => (
    <Link component={RouterLink} to={to} onClick={onNavigate} color="inherit" underline="hover">
      {label}
    </Link>
  );
  return (
    <>
      {link(artistRoute(song.artist), song.artist)} • {link(albumRoute(song.album, song.albumArtist), song.album)}
    </>
  );
}
