import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useMatch } from "react-router-dom";
import { api, type Song } from "../api";
import { fillAutoFlow, flowCandidates } from "../utils/autoFlow";
import { useApp, useLibraryData } from "./AppContext";

export function useAutoFlow(queue: Song[], index: number, setQueue: Dispatch<SetStateAction<Song[]>>, playSongs: (songs: Song[]) => void) {
  const { settings } = useApp();
  const [enabled, setEnabled] = useState(false);
  const onPage = useMatch("/auto-flow") !== null;
  const needed = (onPage || enabled) && !!settings;
  const { data: library, loading, error, reload } = useLibraryData(
    () => needed ? api.getSongs() : Promise.resolve(null),
    [needed, settings?.musicFolder],
  );
  const config = settings?.autoFlow;
  const candidates = useMemo(() => library && config ? flowCandidates(library, config) : [], [library, config]);

  useEffect(() => {
    if (!enabled || loading || error || !config) return;
    const added = fillAutoFlow(candidates, queue, index, config);
    if (added.length) setQueue((latest) => latest === queue ? [...latest, ...added] : latest);
  }, [enabled, loading, error, config, candidates, queue, index, setQueue]);

  function start() {
    if (loading || error || !candidates.length) return;
    playSongs([candidates[Math.floor(Math.random() * candidates.length)]]);
    setEnabled(true);
  }

  return {
    enabled, library, loading, error, reload, matches: candidates.length,
    start, stop: () => setEnabled(false),
  };
}
