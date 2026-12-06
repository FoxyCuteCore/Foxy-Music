import FolderOpenRounded from "@mui/icons-material/FolderOpenRounded";
import LibraryMusicRounded from "@mui/icons-material/LibraryMusicRounded";
import { Button } from "@mui/material";
import { useNavigate } from "react-router-dom";
import EmptyState from "./EmptyState";

/** Shown when no music folder has been chosen yet. */
export default function NoLibrary() {
  const navigate = useNavigate();
  return (
    <EmptyState
      icon={LibraryMusicRounded}
      title="Choose your music folder"
      message="Pick the folder where your music lives. Foxy Music will scan it, read the tags and build your library."
      action={
        <Button variant="contained" startIcon={<FolderOpenRounded />} onClick={() => navigate("/settings")}>
          Open settings
        </Button>
      }
    />
  );
}
