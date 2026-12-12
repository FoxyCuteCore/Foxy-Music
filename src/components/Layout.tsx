import MenuRounded from "@mui/icons-material/MenuRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import {
  AppBar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  ButtonBase,
  CircularProgress,
  Drawer,
  IconButton,
  LinearProgress,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import MiniPlayer from "./MiniPlayer";
import { isActive, NAV_ITEMS } from "./navigation";
import NowPlaying from "./NowPlaying";
import { QueueDock, QueueToggle } from "./PlaybackQueue";

function Logo({ size = 40 }: { size?: number }) {
  return <Box component="img" src="/logo.svg" alt="" sx={{ width: size, height: size, display: "block" }} />;
}

function RescanButton() {
  const { rescan, scanning, settings, scanProgress } = useApp();
  const pct = scanProgress && scanProgress.total ? (scanProgress.processed / scanProgress.total) * 100 : undefined;
  return (
    <Tooltip
      title={
        scanning
          ? `Scanning… ${scanProgress ? `${scanProgress.processed}/${scanProgress.total}` : ""}`
          : "Rescan music folder"
      }
    >
      <span>
        <IconButton
          aria-label="Rescan music folder"
          onClick={() => rescan()}
          disabled={scanning || !settings?.musicFolder}
          sx={{ position: "relative" }}
        >
          {scanning ? (
            <CircularProgress size={22} variant={pct == null ? "indeterminate" : "determinate"} value={pct} />
          ) : (
            <RefreshRounded />
          )}
        </IconButton>
      </span>
    </Tooltip>
  );
}

function NavigationRail() {
  const theme = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <Box
      component="nav"
      aria-label="Main"
      sx={{
        width: 88,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 1.5,
        py: 2,
        bgcolor: theme.m3.surface,
        overflowY: "auto",
      }}
    >
      <Box sx={{ mb: 2 }}>
        <Logo />
      </Box>
      {NAV_ITEMS.filter((item) => !item.mobileOnly).map((item) => {
        const active = isActive(item, pathname);
        const Icon = active ? item.activeIcon : item.icon;
        return (
          <ButtonBase
            key={item.path}
            onClick={() => navigate(item.path)}
            aria-current={active ? "page" : undefined}
            sx={{
              flexDirection: "column",
              gap: 0.5,
              width: 72,
              borderRadius: 4,
              mt: item.path === "/settings" ? "auto" : 0,
              color: active ? theme.m3.onSurface : theme.m3.onSurfaceVariant,
            }}
          >
            <Box
              sx={{
                width: 56,
                height: 32,
                borderRadius: 4,
                display: "grid",
                placeItems: "center",
                bgcolor: active ? theme.m3.secondaryContainer : "transparent",
                color: active ? theme.m3.onSecondaryContainer : "inherit",
                transition: "background-color .2s",
                "&:hover": { bgcolor: active ? theme.m3.secondaryContainer : theme.m3.surfaceContainerHigh },
              }}
            >
              <Icon />
            </Box>
            <Typography variant="caption" sx={{ fontWeight: active ? 700 : 500 }}>
              {item.label}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

function MobileBottomBar() {
  const theme = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const items = NAV_ITEMS.filter((i) => i.bottom);
  const value = items.findIndex((i) => isActive(i, pathname));
  return (
    <BottomNavigation
      value={value}
      onChange={(_, v) => navigate(items[v].path)}
      sx={{
        height: "calc(80px + env(safe-area-inset-bottom))",
        pb: "env(safe-area-inset-bottom)",
        bgcolor: theme.m3.surfaceContainer,
        "& .MuiBottomNavigationAction-root": { minWidth: 0, px: 0, gap: 0.5, color: theme.m3.onSurfaceVariant },
        "& .Mui-selected": { color: `${theme.m3.onSurface} !important` },
        "& .MuiBottomNavigationAction-label.Mui-selected": { fontSize: 12, fontWeight: 700 },
        "& .MuiBottomNavigationAction-label": { fontSize: 12, opacity: 1 },
      }}
    >
      {items.map((item, i) => {
        const active = i === value;
        const Icon = active ? item.activeIcon : item.icon;
        return (
          <BottomNavigationAction
            key={item.path}
            label={item.label}
            showLabel
            icon={
              <Box
                sx={{
                  width: 64,
                  height: 32,
                  borderRadius: 4,
                  display: "grid",
                  placeItems: "center",
                  bgcolor: active ? theme.m3.secondaryContainer : "transparent",
                  color: active ? theme.m3.onSecondaryContainer : "inherit",
                }}
              >
                <Icon />
              </Box>
            }
          />
        );
      })}
    </BottomNavigation>
  );
}

function NavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const theme = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <Drawer
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: 300, borderRadius: "0 16px 16px 0", bgcolor: theme.m3.surfaceContainerLow } } }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, p: 3, pt: "calc(24px + env(safe-area-inset-top))" }}>
        <Logo size={36} />
        <Typography variant="h6">Foxy Music</Typography>
      </Box>
      <List sx={{ px: 1.5 }}>
        {NAV_ITEMS.map((item) => {
          const active = isActive(item, pathname);
          const Icon = active ? item.activeIcon : item.icon;
          return (
            <ListItemButton
              key={item.path}
              selected={active}
              onClick={() => {
                navigate(item.path);
                onClose();
              }}
              sx={{
                borderRadius: 7,
                height: 56,
                "&.Mui-selected, &.Mui-selected:hover": {
                  bgcolor: theme.m3.secondaryContainer,
                  color: theme.m3.onSecondaryContainer,
                },
              }}
            >
              <ListItemIcon sx={{ color: "inherit" }}>
                <Icon />
              </ListItemIcon>
              <ListItemText primary={item.label} />
            </ListItemButton>
          );
        })}
      </List>
    </Drawer>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { scanning } = useApp();
  const [nowPlaying, setNowPlaying] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const toggleQueue = () => setQueueOpen((open) => !open);
  const [drawer, setDrawer] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const closeNowPlaying = useCallback(() => setNowPlaying(false), []);

  useEffect(() => {
    if (pathname !== "/queue") scroller.current?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    if (desktop && pathname === "/queue") {
      setQueueOpen(true);
      navigate("/", { replace: true });
    }
  }, [desktop, pathname, navigate]);

  const title = [...NAV_ITEMS].reverse().find((i) => isActive(i, pathname))?.label ?? "Foxy Music";

  return (
    <Box sx={{ height: "100dvh", display: "flex", flexDirection: "column", bgcolor: theme.m3.surface }}>
      <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
        {desktop && <NavigationRail />}
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <AppBar
            position="static"
            elevation={0}
            color="transparent"
            sx={{ bgcolor: desktop ? theme.m3.surface : theme.m3.surfaceContainer, pt: desktop ? 0 : "env(safe-area-inset-top)" }}
          >
            <Toolbar sx={{ gap: 1, minHeight: { xs: 64 } }}>
              {!desktop && (
                <IconButton edge="start" aria-label="Open navigation" onClick={() => setDrawer(true)}>
                  <MenuRounded />
                </IconButton>
              )}
              <Typography variant="h6" sx={{ flex: 1 }} noWrap>
                {desktop ? "" : title}
              </Typography>
              <RescanButton />
            </Toolbar>
            {scanning && <LinearProgress sx={{ position: "absolute", left: 0, right: 0, bottom: 0 }} />}
          </AppBar>
          <Box
            component="main"
            ref={scroller}
            sx={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              px: { xs: 1.5, md: 4 },
              pt: { xs: 2, md: 1 },
              pb: 4,
              bgcolor: desktop ? theme.m3.surfaceContainerLow : undefined,
              borderTopLeftRadius: desktop ? 24 : 0,
            }}
          >
            <Box sx={{ maxWidth: 1400, mx: "auto" }}>{children}</Box>
          </Box>
        </Box>
        {desktop && <QueueDock open={queueOpen} id="player-queue" />}
      </Box>
      <Box sx={desktop ? undefined : { bgcolor: theme.m3.surfaceContainer, pt: 0.5 }}>
        <MiniPlayer
          onExpand={() => setNowPlaying(true)}
          queueToggle={<QueueToggle open={queueOpen} onToggle={toggleQueue} controls="player-queue" />}
        />
      </Box>
      {!desktop && <MobileBottomBar />}
      {!desktop && <NavDrawer open={drawer} onClose={() => setDrawer(false)} />}
      <NowPlaying open={nowPlaying} onClose={closeNowPlaying} queueOpen={queueOpen} onToggleQueue={toggleQueue} />
    </Box>
  );
}
