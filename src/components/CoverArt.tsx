import MusicNoteRounded from "@mui/icons-material/MusicNoteRounded";
import { Box, useTheme, type SxProps, type Theme } from "@mui/material";
import { useState, type ElementType } from "react";
import { fileUrl } from "../api";

interface Props {
  path: string | null | undefined;
  size?: number | string;
  radius?: number;
  icon?: ElementType;
  alt?: string;
  sx?: SxProps<Theme>;
}

/** Album art from a local cache path or URL, with an M3 tonal placeholder. */
export default function CoverArt({ path, size = 48, radius = 8, icon: Icon = MusicNoteRounded, alt = "", sx }: Props) {
  const theme = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const src = fileUrl(path);
  const showImage = src && failed !== src;
  return (
    <Box
      sx={{
        width: size,
        height: size,
        aspectRatio: "1",
        flexShrink: 0,
        borderRadius: `${radius}px`,
        overflow: "hidden",
        bgcolor: theme.m3.secondaryContainer,
        color: theme.m3.onSecondaryContainer,
        display: "grid",
        placeItems: "center",
        ...sx,
      }}
    >
      {showImage ? (
        <Box
          component="img"
          src={src}
          alt={alt}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(src)}
          sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : (
        <Icon sx={{ fontSize: typeof size === "number" ? Math.max(20, size * 0.42) : 48, opacity: 0.8 }} />
      )}
    </Box>
  );
}
