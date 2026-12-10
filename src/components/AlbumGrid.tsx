import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import { Box, Card, CardActionArea, Fab, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { api, type Album } from "../api";
import { usePlayer } from "../context/PlayerContext";
import { albumRoute } from "../utils/routes";
import CoverArt from "./CoverArt";

export function AlbumCard({ album, width }: { album: Album; width?: number }) {
  const navigate = useNavigate();
  const { playSongs } = usePlayer();
  const play = async (e: React.MouseEvent) => {
    e.stopPropagation();
    playSongs(await api.getAlbumSongs(album.name, album.albumArtist));
  };
  return (
    <Card sx={{ width, flexShrink: 0, bgcolor: "transparent", "&:hover .play-fab": { opacity: 1, transform: "none" } }}>
      <CardActionArea onClick={() => navigate(albumRoute(album.name, album.albumArtist))} sx={{ p: 1, borderRadius: 4 }}>
        <Box sx={{ position: "relative" }}>
          <CoverArt path={album.coverPath} size="100%" radius={16} />
          <Fab
            component="span"
            size="small"
            className="play-fab"
            aria-label={`Play ${album.name}`}
            onClick={play}
            sx={{
              position: "absolute",
              right: 8,
              bottom: 8,
              opacity: { xs: 1, md: 0 },
              transform: { md: "translateY(6px)" },
              transition: "all .2s",
            }}
          >
            <PlayArrowRounded />
          </Fab>
        </Box>
        <Typography variant="subtitle2" noWrap sx={{ mt: 1 }}>
          {album.name}
        </Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          {album.albumArtist}
          {album.year ? ` • ${album.year}` : ""}
        </Typography>
      </CardActionArea>
    </Card>
  );
}

export default function AlbumGrid({ albums }: { albums: Album[] }) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(auto-fill, minmax(180px, 1fr))" },
        gap: { xs: 0.5, sm: 1 },
      }}
    >
      {albums.map((a) => (
        <AlbumCard key={`${a.albumArtist}\u0000${a.name}`} album={a} />
      ))}
    </Box>
  );
}
