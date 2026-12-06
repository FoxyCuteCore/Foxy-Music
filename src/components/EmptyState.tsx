import { Box, Typography, useTheme } from "@mui/material";
import type { ElementType, ReactNode } from "react";

interface Props {
  icon: ElementType;
  title: string;
  message?: ReactNode;
  action?: ReactNode;
}

export default function EmptyState({ icon: Icon, title, message, action }: Props) {
  const theme = useTheme();
  return (
    <Box sx={{ textAlign: "center", py: 8, px: 2, display: "grid", justifyItems: "center", gap: 1.5 }}>
      <Box
        sx={{
          width: 96,
          height: 96,
          borderRadius: "32px",
          display: "grid",
          placeItems: "center",
          bgcolor: theme.m3.tertiaryContainer,
          color: theme.m3.onTertiaryContainer,
        }}
      >
        <Icon sx={{ fontSize: 48 }} />
      </Box>
      <Typography variant="h6">{title}</Typography>
      {message && (
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
          {message}
        </Typography>
      )}
      {action}
    </Box>
  );
}
