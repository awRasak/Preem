"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayer } from "@/lib/player-context";

const PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0],
  "Bass Boost": [6, 4, 0, 0, 0],
  "Treble Boost": [0, 0, 0, 4, 6],
  Vocal: [-2, 0, 4, 2, -2],
  "Rock": [4, 2, -1, 2, 4],
  "Electronic": [5, 3, 0, 3, 5],
};

const BANDS = ["60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz"];
const FREQUENCIES = [60, 230, 910, 3600, 14000];

// Web Audio-based equalizer. Routes the player's audio element through
// BiquadFilter nodes for 5 frequency bands. Presets apply gain values.
export function Equalizer() {
  const { audioRef } = usePlayer();
  const [activePreset, setActivePreset] = useState("Flat");
  const [gains, setGains] = useState<number[]>([0, 0, 0, 0, 0]);
  const [enabled, setEnabled] = useState(false);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const connectedRef = useRef(false);

  // Set up Web Audio graph on first enable.
  useEffect(() => {
    if (!enabled || connectedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;

    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      contextRef.current = ctx;

      const source = ctx.createMediaElementSource(audio);
      sourceRef.current = source;

      const filters = FREQUENCIES.map((freq, i) => {
        const filter = ctx.createBiquadFilter();
        filter.type = i === 0 ? "lowshelf" : i === FREQUENCIES.length - 1 ? "highshelf" : "peaking";
        filter.frequency.value = freq;
        filter.gain.value = gains[i];
        filter.Q.value = 1;
        return filter;
      });
      filtersRef.current = filters;

      // Connect: source → filter0 → filter1 → ... → filterN → destination
      let node: AudioNode = source;
      for (const filter of filters) {
        node.connect(filter);
        node = filter;
      }
      node.connect(ctx.destination);

      connectedRef.current = true;
    } catch (err) {
      console.error("Equalizer setup failed:", err);
      // Defer the state update to avoid cascading renders.
      setTimeout(() => setEnabled(false), 0);
    }

    return () => {
      // Don't tear down on every render — only on unmount.
    };
  }, [enabled, audioRef, gains]);

  // Update gains when sliders change.
  useEffect(() => {
    filtersRef.current.forEach((filter, i) => {
      if (filter) filter.gain.value = gains[i];
    });
  }, [gains]);

  function applyPreset(name: string) {
    setActivePreset(name);
    setGains([...PRESETS[name]]);
  }

  function updateGain(index: number, value: number) {
    const next = [...gains];
    next[index] = value;
    setGains(next);
    setActivePreset("Custom");
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wide text-muted">Equalizer</span>
        <button
          onClick={() => setEnabled(!enabled)}
          className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
            enabled ? "bg-accent text-[#1a0d05]" : "text-muted hover:text-paper"
          }`}
        >
          {enabled ? "On" : "Off"}
        </button>
      </div>

      {enabled && (
        <>
          {/* Presets */}
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(PRESETS).map((name) => (
              <button
                key={name}
                onClick={() => applyPreset(name)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  activePreset === name ? "bg-accent text-[#1a0d05]" : "text-muted hover:text-paper"
                }`}
              >
                {name}
              </button>
            ))}
          </div>

          {/* Band sliders */}
          <div className="flex items-end justify-between gap-2">
            {BANDS.map((band, i) => (
              <div key={band} className="flex flex-col items-center gap-1">
                <div className="relative h-20 w-6">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={gains[i]}
                    onChange={(e) => updateGain(i, Number(e.target.value))}
                    className="absolute inset-0 h-6 w-20 cursor-pointer appearance-none rounded-full bg-line-strong accent-accent"
                    style={{ transform: "rotate(-90deg)", transformOrigin: "center center", top: "50%", left: "50%", marginTop: "-12px", marginLeft: "-40px" }}
                    aria-label={`${band} gain`}
                  />
                </div>
                <span className="text-[9px] text-muted">{band}</span>
                <span className="font-mono text-[9px] text-muted">{gains[i] > 0 ? `+${gains[i]}` : gains[i]}dB</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
