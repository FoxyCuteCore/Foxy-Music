import { Box, Slider, Typography } from "@mui/material";
import { useState } from "react";
import { usePlaybackTime, usePlayer } from "../context/PlayerContext";
import { formatDuration } from "../utils/format";

export default function SeekBar({ compact = false }: { compact?: boolean }) {
  const { seek, current } = usePlayer();
  const { position, duration: mediaDuration } = usePlaybackTime();
  const duration = mediaDuration || current?.duration || 0;
  const [dragging, setDragging] = useState<number | null>(null);
  const value = dragging ?? position;
  const label = (
    <>
      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums", minWidth: 36 }}>
        {formatDuration(value)}
      </Typography>
    </>
  );
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, width: "100%", flexDirection: compact ? "row" : "column" }}>
      {compact && label}
      <Slider
        aria-label="Seek"
        size={compact ? "small" : "medium"}
        min={0}
        max={duration || 1}
        step={0.5}
        value={Math.min(value, duration || 1)}
        disabled={!current}
        onChange={(_, v) => setDragging(v as number)}
        onChangeCommitted={(_, v) => {
          seek(v as number);
          setDragging(null);
        }}
        sx={{ py: compact ? 1 : 1.5 }}
      />
      {compact ? (
        <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums", minWidth: 36 }}>
          {formatDuration(duration)}
        </Typography>
      ) : (
        <Box sx={{ display: "flex", justifyContent: "space-between", width: "100%", mt: -1 }}>
          {label}
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
            {formatDuration(duration)}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
