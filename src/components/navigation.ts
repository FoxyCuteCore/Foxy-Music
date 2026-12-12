import AlbumOutlined from "@mui/icons-material/AlbumOutlined";
import AlbumRounded from "@mui/icons-material/AlbumRounded";
import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import CategoryRounded from "@mui/icons-material/CategoryRounded";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import HomeRounded from "@mui/icons-material/HomeRounded";
import LibraryMusicOutlined from "@mui/icons-material/LibraryMusicOutlined";
import LibraryMusicRounded from "@mui/icons-material/LibraryMusicRounded";
import PlaylistPlayRounded from "@mui/icons-material/PlaylistPlayRounded";
import QueueMusicOutlined from "@mui/icons-material/QueueMusicOutlined";
import QueueMusicRounded from "@mui/icons-material/QueueMusicRounded";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import SearchRounded from "@mui/icons-material/SearchRounded";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import type { SvgIconComponent } from "@mui/icons-material";

export interface NavItem {
  path: string;
  label: string;
  icon: SvgIconComponent;
  activeIcon: SvgIconComponent;
  /** Shown in the mobile bottom navigation bar. */
  bottom: boolean;
  mobileOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Home", icon: HomeOutlined, activeIcon: HomeRounded, bottom: true },
  { path: "/search", label: "Search", icon: SearchOutlined, activeIcon: SearchRounded, bottom: true },
  { path: "/songs", label: "Songs", icon: LibraryMusicOutlined, activeIcon: LibraryMusicRounded, bottom: true },
  { path: "/albums", label: "Albums", icon: AlbumOutlined, activeIcon: AlbumRounded, bottom: true },
  { path: "/genres", label: "Genres", icon: CategoryOutlined, activeIcon: CategoryRounded, bottom: false },
  { path: "/playlists", label: "Playlists", icon: QueueMusicOutlined, activeIcon: QueueMusicRounded, bottom: true },
  { path: "/auto-flow", label: "Auto Flow", icon: AutoAwesomeOutlined, activeIcon: AutoAwesomeRounded, bottom: false },
  { path: "/queue", label: "Queue", icon: PlaylistPlayRounded, activeIcon: PlaylistPlayRounded, bottom: false, mobileOnly: true },
  { path: "/settings", label: "Settings", icon: SettingsOutlined, activeIcon: SettingsRounded, bottom: false },
];

export function isActive(item: NavItem, pathname: string) {
  return item.path === "/" ? pathname === "/" : pathname === item.path || pathname.startsWith(`${item.path}/`);
}
