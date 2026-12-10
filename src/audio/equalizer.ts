export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_MIN_GAIN = -12;
export const EQ_MAX_GAIN = 12;

export interface EqPreset {
  id: string;
  name: string;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  { id: "flat", name: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: "bass", name: "Bass boost", gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  { id: "treble", name: "Treble boost", gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
  { id: "vocal", name: "Vocal", gains: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1] },
  { id: "rock", name: "Rock", gains: [5, 4, 2, -1, -2, -1, 2, 3, 4, 5] },
  { id: "pop", name: "Pop", gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  { id: "jazz", name: "Jazz", gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
  { id: "classical", name: "Classical", gains: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4] },
  { id: "electronic", name: "Electronic", gains: [5, 4, 1, 0, -2, 2, 1, 1, 4, 5] },
  { id: "hiphop", name: "Hip-hop", gains: [5, 4, 1, 3, -1, -1, 1, -1, 2, 3] },
  { id: "acoustic", name: "Acoustic", gains: [4, 3, 2, 1, 2, 2, 3, 3, 2, 1] },
  { id: "loudness", name: "Loudness", gains: [6, 4, 0, 0, -2, 0, -1, -4, 5, 1] },
];

export const clampGain = (g: number) =>
  Math.min(EQ_MAX_GAIN, Math.max(EQ_MIN_GAIN, Number.isFinite(g) ? g : 0));

/** Returns the preset whose gains exactly match, or "custom". */
export function matchPreset(gains: number[]): string {
  const found = EQ_PRESETS.find((p) => p.gains.every((g, i) => Math.abs(g - (gains[i] ?? 0)) < 0.05));
  return found ? found.id : "custom";
}

export function presetGains(id: string): number[] | undefined {
  return EQ_PRESETS.find((p) => p.id === id)?.gains.slice();
}

export function formatFrequency(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

const dbToGain = (db: number) => Math.pow(10, db / 20);

/**
 * Web Audio graph: source -> preamp -> 10 peaking filters -> low-shelf bass boost -> destination.
 * Created lazily on first play, because AudioContext requires a user gesture.
 */
export class EqualizerEngine {
  private ctx: AudioContext | null = null;
  private preamp: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private bass: BiquadFilterNode | null = null;
  private connected = new WeakSet<HTMLMediaElement>();

  attach(audio: HTMLMediaElement) {
    if (this.connected.has(audio)) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx ??= new Ctx();
      const ctx = this.ctx;
      const source = ctx.createMediaElementSource(audio);
      this.preamp = ctx.createGain();
      this.filters = EQ_FREQUENCIES.map((f, i) => {
        const node = ctx.createBiquadFilter();
        node.type = i === 0 ? "lowshelf" : i === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking";
        node.frequency.value = f;
        node.Q.value = 1.1;
        node.gain.value = 0;
        return node;
      });
      this.bass = ctx.createBiquadFilter();
      this.bass.type = "lowshelf";
      this.bass.frequency.value = 90;
      let node: AudioNode = source.connect(this.preamp);
      for (const f of this.filters) node = node.connect(f);
      node.connect(this.bass).connect(ctx.destination);
      this.connected.add(audio);
    } catch (e) {
      console.warn("Equalizer unavailable", e);
    }
  }

  resume() {
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  apply(enabled: boolean, preamp: number, gains: number[], bassBoost: number) {
    if (!this.ctx || !this.preamp || !this.bass) return;
    const t = this.ctx.currentTime;
    this.preamp.gain.setTargetAtTime(enabled ? dbToGain(clampGain(preamp)) : 1, t, 0.02);
    this.filters.forEach((f, i) =>
      f.gain.setTargetAtTime(enabled ? clampGain(gains[i] ?? 0) : 0, t, 0.02),
    );
    this.bass.gain.setTargetAtTime(enabled ? Math.max(0, Math.min(12, bassBoost)) : 0, t, 0.02);
  }
}
