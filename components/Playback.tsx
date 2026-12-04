'use client';
import { useEffect, useState } from 'react';
import { getEngine } from '@/lib/audio';
import { BARS, BAR_SECONDS } from '@/lib/config';
import type { Beat } from '@/lib/types';
import { drumStepCount } from '@/lib/beat';
import { PauseIcon, PlayIcon } from './Icons';

/** Which beat (by key) the shared engine is playing, so only one plays at a time. */
let current: string | null = null;
let paused = false;
const subs = new Set<(k: string | null) => void>();
function setCurrent(k: string | null, isPaused = false) { current = k; paused = isPaused; subs.forEach((s) => s(k)); }

export function usePlayback() {
  const [state, setState] = useState({ key: current, paused });
  useEffect(() => {
    const update = () => setState({ key: current, paused });
    subs.add(update); update();
    return () => { subs.delete(update); };
  }, []);
  return state;
}

export function usePlaying() {
  const state = usePlayback();
  return state.paused ? null : state.key;
}

export async function toggleStudioPlayback(key: string, beat: Beat) {
  const engine = getEngine();
  if (current !== key) return playBeat(key, beat);
  if (paused) {
    engine.setBeat(beat);
    setCurrent(key);
    await engine.resume();
  } else if (engine.playing) {
    engine.pause();
    setCurrent(key, true);
  } else stopAll();
}

export async function playBeat(key: string, beat: Beat) {
  window.dispatchEvent(new Event('flipthis:stop-song-audio'));
  window.dispatchEvent(new Event('flipthis:close-song-previews'));
  const engine = getEngine();
  if (current === key) { engine.stop(); setCurrent(null); return; }
  setCurrent(key);
  await engine.play(beat);
}

/** Plays a beat from any point (seconds), replacing whatever was playing. */
export async function seekBeat(key: string, beat: Beat, seconds: number) {
  window.dispatchEvent(new Event('flipthis:stop-song-audio'));
  window.dispatchEvent(new Event('flipthis:close-song-previews'));
  setCurrent(key);
  await getEngine().play(beat, seconds);
}

/** Play / pause / resume for one beat: pausing keeps the position, playing again continues from it. */
export async function togglePauseBeat(key: string, beat: Beat) {
  const engine = getEngine();
  if (current === key && paused) {
    engine.setBeat(beat);
    setCurrent(key);
    await engine.resume();
  } else if (current === key) {
    engine.pause();
    setCurrent(key, true);
  } else await seekBeat(key, beat, 0);
}

export async function restartBeat(key: string, beat: Beat) {
  stopAll();
  await playBeat(key, beat);
}

export function stopAll() { getEngine().stop(); setCurrent(null); }

export function usePosition() {
  const [pos, setPos] = useState<{ bar: number; step: number }>({ bar: -1, step: -1 });
  useEffect(() => getEngine().onPosition((bar, step) => setPos({ bar, step })), []);
  return pos;
}

/** Play/pause plus a clickable timeline: click anywhere to jump there. */
export function BeatPlayer({ id, beat, label, big }: { id: string; beat: Beat; label: string; big?: boolean }) {
  const playback = usePlayback();
  const active = playback.key === id;
  const playing = active && !playback.paused;
  const { bar, step } = usePosition();
  const count = drumStepCount(beat);
  const pct = active && bar >= 0 ? ((bar * count + step + 1) / (BARS * count)) * 100 : 0;
  useEffect(() => () => { if (current === id) stopAll(); }, [id]);
  const total = BARS * BAR_SECONDS;
  const seekTo = (fraction: number) => {
    // Snap to the sixteenth-note grid so drums land on time.
    const sixteenth = BAR_SECONDS / 16;
    void seekBeat(id, beat, Math.min(total - sixteenth, Math.max(0, Math.floor(fraction * total / sixteenth) * sixteenth)));
  };
  const currentBar = active && bar >= 0 ? bar + 1 : 1;
  return (
    <div className="row beat-player" style={{ gap: 12, flexWrap: 'nowrap' }}>
      <button type="button" className={`btn ${playing ? 'btn-dark' : 'btn-primary'} btn-play`} style={big ? { height: 56, width: 84 } : undefined}
        onClick={() => togglePauseBeat(id, beat)} aria-label={`${playing ? 'Pause' : active ? 'Resume' : 'Play'} ${label}`} aria-pressed={playing}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="timeline grow" role="slider" tabIndex={0} aria-label={`Seek ${label}`} aria-valuemin={1} aria-valuemax={BARS} aria-valuenow={currentBar} aria-valuetext={`Bar ${currentBar} of ${BARS}`}
        onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); seekTo((event.clientX - rect.left) / rect.width); }}
        onKeyDown={event => {
          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (event.key === 'Home') { event.preventDefault(); seekTo(0); }
          else if (step) { event.preventDefault(); seekTo(Math.min(BARS - 1, Math.max(0, currentBar - 1 + step)) / BARS); }
        }}>
        <div className="timeline-track"><div className="timeline-fill" style={{ width: `${pct}%` }} /></div>
        {active && <span className="timeline-knob" style={{ left: `${pct}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}
