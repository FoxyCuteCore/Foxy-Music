import { Box, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

interface Props {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export default function PageHeader({ title, subtitle, actions }: Props) {
  return (
    <Stack
      direction="row"
      sx={{ alignItems: "center", gap: 2, flexWrap: "wrap", mb: 2, px: { xs: 0.5, md: 0 } }}
    >
      <Box sx={{ flex: 1, minWidth: 180 }}>
        <Typography variant="h4" component="h1" sx={{ fontSize: { xs: 28, md: 34 } }}>
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>{actions}</Stack>}
    </Stack>
  );
}
