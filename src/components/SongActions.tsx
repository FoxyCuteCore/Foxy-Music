import AlbumRounded from "@mui/icons-material/AlbumRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import PlaylistAddRounded from "@mui/icons-material/PlaylistAddRounded";
import PlaylistPlayRounded from "@mui/icons-material/PlaylistPlayRounded";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import RemoveCircleOutlineRounded from "@mui/icons-material/RemoveCircleOutlineRounded";
import { Divider, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { Song } from "../api";
import { usePlayer } from "../context/PlayerContext";
import { albumRoute } from "../utils/routes";
import AddToPlaylistDialog from "./AddToPlaylistDialog";
import TagEditorDialog from "./TagEditorDialog";

export interface ExtraMenuAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
}

interface SongActionsValue {
  openSongMenu: (anchor: HTMLElement, song: Song, extra?: ExtraMenuAction[]) => void;
  openAddToPlaylist: (songs: Song[]) => void;
  openTagEditor: (song: Song) => void;
}

const SongActionsContext = createContext<SongActionsValue | null>(null);

export function SongActionsProvider({ children }: { children: ReactNode }) {
  const { playNext, addToQueue } = usePlayer();
  const navigate = useNavigate();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; song: Song; extra?: ExtraMenuAction[] } | null>(null);
  const [playlistSongs, setPlaylistSongs] = useState<Song[] | null>(null);
  const [editing, setEditing] = useState<Song | null>(null);

  const openSongMenu = useCallback(
    (anchor: HTMLElement, song: Song, extra?: ExtraMenuAction[]) => setMenu({ anchor, song, extra }),
    [],
  );
  const value = useMemo(
    () => ({ openSongMenu, openAddToPlaylist: setPlaylistSongs, openTagEditor: setEditing }),
    [openSongMenu],
  );

  const act = (fn: (s: Song) => void) => () => {
    if (menu) fn(menu.song);
    setMenu(null);
  };

  return (
    <SongActionsContext.Provider value={value}>
      {children}
      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={act((s) => playNext([s]))}>
          <ListItemIcon><PlaylistPlayRounded /></ListItemIcon>
          <ListItemText>Play next</ListItemText>
        </MenuItem>
        <MenuItem onClick={act((s) => addToQueue([s]))}>
          <ListItemIcon><QueueMusicRounded /></ListItemIcon>
          <ListItemText>Add to queue</ListItemText>
        </MenuItem>
        <MenuItem onClick={act((s) => setPlaylistSongs([s]))}>
          <ListItemIcon><PlaylistAddRounded /></ListItemIcon>
          <ListItemText>Add to playlist…</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem onClick={act((s) => navigate(albumRoute(s.album, s.albumArtist)))}>
          <ListItemIcon><AlbumRounded /></ListItemIcon>
          <ListItemText>Go to album</ListItemText>
        </MenuItem>
        <MenuItem onClick={act((s) => setEditing(s))}>
          <ListItemIcon><EditRounded /></ListItemIcon>
          <ListItemText>Edit song info</ListItemText>
        </MenuItem>
        {menu?.extra?.map((x) => (
          <MenuItem
            key={x.label}
            onClick={() => {
              x.onClick();
              setMenu(null);
            }}
          >
            <ListItemIcon>{x.icon ?? <RemoveCircleOutlineRounded />}</ListItemIcon>
            <ListItemText>{x.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
      <AddToPlaylistDialog songs={playlistSongs} onClose={() => setPlaylistSongs(null)} />
      <TagEditorDialog song={editing} onClose={() => setEditing(null)} />
    </SongActionsContext.Provider>
  );
}

export function useSongActions() {
  const ctx = useContext(SongActionsContext);
  if (!ctx) throw new Error("useSongActions must be used inside SongActionsProvider");
  return ctx;
}
