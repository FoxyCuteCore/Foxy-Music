import CategoryRounded from "@mui/icons-material/CategoryRounded";
import { Box, Card, CardActionArea, Typography, useTheme } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import CoverArt from "../components/CoverArt";
import EmptyState from "../components/EmptyState";
import LoadingState from "../components/LoadingState";
import NoLibrary from "../components/NoLibrary";
import PageHeader from "../components/PageHeader";
import { useApp, useLibraryData } from "../context/AppContext";
import { plural } from "../utils/format";
import { genreRoute } from "../utils/routes";

export default function GenresPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { settings } = useApp();
  const { data: genres, loading } = useLibraryData(() => api.getGenres());
  if (settings && !settings.musicFolder) return <NoLibrary />;
  const palette = [
    [theme.m3.primaryContainer, theme.m3.onPrimaryContainer],
    [theme.m3.secondaryContainer, theme.m3.onSecondaryContainer],
    [theme.m3.tertiaryContainer, theme.m3.onTertiaryContainer],
  ];
  return (
    <>
      <PageHeader title="Genres" subtitle={genres ? plural(genres.length, "genre") : undefined} />
      {loading && !genres ? (
        <LoadingState />
      ) : genres?.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", sm: "repeat(auto-fill, minmax(220px, 1fr))" }, gap: 1.5 }}>
          {genres.map((g, i) => {
            const [bg, fg] = palette[i % palette.length];
            return (
              <Card key={g.name} sx={{ bgcolor: bg, color: fg, borderRadius: 5 }}>
                <CardActionArea onClick={() => navigate(genreRoute(g.name))} sx={{ p: 2, height: 120, display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 1 }}>
                  <Box sx={{ minWidth: 0, alignSelf: "stretch", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                    <Typography variant="h6" sx={{ lineHeight: 1.2, wordBreak: "break-word" }}>
                      {g.name}
                    </Typography>
                    <Typography variant="body2" sx={{ opacity: 0.8 }}>
                      {plural(g.songCount, "song")} • {plural(g.albumCount, "album")}
                    </Typography>
                  </Box>
                  <CoverArt path={g.coverPath} icon={CategoryRounded} size={64} radius={12} sx={{ transform: "rotate(12deg)", boxShadow: 3 }} />
                </CardActionArea>
              </Card>
            );
          })}
        </Box>
      ) : (
        <EmptyState icon={CategoryRounded} title="No genres found" />
      )}
    </>
  );
}
