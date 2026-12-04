'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getEngine } from '@/lib/audio';
import { MAX_DRUM_PATTERNS, PATTERN_LETTERS, addPattern, cloneBeat, drumPatterns, drumStepCount, patternAt, removePattern, resizeDrums } from '@/lib/beat';
import { BAR_SECONDS, BARS, DRUM_ROWS, KITS, LANES, LOOP_BY_ID, type DrumRow, type KitId, type LaneId, type LoopDef } from '@/lib/config';
import type { Beat, DrumSteps } from '@/lib/types';
import { loopLabel } from '@/lib/loopLabels';
import peaks from '@/lib/peaks.json';
import generatedPeaks from '@/lib/generatedPeaks.json';
import { playBeat, restartBeat, seekBeat, toggleStudioPlayback, stopAll, usePlayback, usePosition } from './Playback';
import { PlayIcon, PauseIcon, StopIcon } from './Icons';

const PEAKS = { ...peaks, ...generatedPeaks } as Record<string, number[]>;
const DRUM_LANE = { color: '#6E6A7C', tint: '#E7E5EE' };
interface Props {
  playKey: string;
  beat: Beat;
  onChange: (next: Beat) => void;
  loops: LoopDef[];
  canEdit: boolean;
  actions?: React.ReactNode;
  /** Optional one-line context shown above the transport (e.g. Flip Back partner). */
  banner?: React.ReactNode;
  loopsTitle?: string;
  loopsHint?: string;
}
type Brush = { lane: LaneId | 'drums'; erase: boolean; id: string; pointer: number; visited: Set<number> };

/** The pattern object at an index, for in-place edits on a cloned beat. */
function patternRef(beat: Beat, index: number): DrumSteps {
  return index === 0 ? beat.steps : beat.patterns![index - 1];
}

export function Studio({ playKey, beat, onChange, loops, canEdit, actions, banner, loopsTitle = 'Your loops', loopsHint }: Props) {
  const engine = getEngine();
  const latest = useRef(beat); latest.current = beat;
  const count = drumStepCount(beat);
  const [status, setStatus] = useState('');
  const playback = usePlayback();
  const active = playback.key === playKey;
  const playing = active && !playback.paused;
  const paused = active && playback.paused;
  const { bar: liveBar, step: liveStep } = usePosition();
  const [selected, setSelected] = useState<Partial<Record<LaneId, string>>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [editingPattern, setEditingPattern] = useState(0);
  const brush = useRef<Brush | null>(null);
  const patterns = drumPatterns(beat);
  const multi = patterns.length > 1;
  const current = Math.min(editingPattern, patterns.length - 1);
  const currentRef = useRef(current); currentRef.current = current;
  const available = useMemo(() => {
    const ids = new Set([...loops.map(loop => loop.id), ...Object.values(beat.place).flatMap(bars => Object.values(bars))]);
    return [...ids].map(id => LOOP_BY_ID[id]).filter((loop): loop is LoopDef => !!loop);
  }, [loops, beat.place]);
  const sounds = (lane: LaneId) => available.filter(loop => loop.lane === lane);
  const selectedSound = (lane: LaneId) => sounds(lane).find(loop => loop.id === selected[lane]) || sounds(lane)[0];

  useEffect(() => { engine.loadLoops(available.map(loop => loop.id)); engine.loadKits(); }, [engine, available]);
  useEffect(() => { if (active) engine.setBeat(beat); }, [engine, beat, active]);
  useEffect(() => () => { stopAll(); }, []);
  const edit = (fn: (b: Beat) => void) => {
    if (!canEdit) return;
    const next = cloneBeat(latest.current); fn(next);
    latest.current = next; onChange(next);
  };
  const replaceBeat = (next: Beat) => { if (!canEdit) return; latest.current = next; onChange(next); };
  function writeCell(lane: LaneId, bar: number, id: string, erase: boolean) {
    if (!canEdit || (!erase && LOOP_BY_ID[id]?.lane !== lane)) return;
    const existing = latest.current.place[lane][String(bar)];
    if ((erase && !existing) || (!erase && existing === id)) return;
    edit(next => { if (erase) delete next.place[lane][String(bar)]; else next.place[lane][String(bar)] = id; });
    const label = LANES.find(item => item.id === lane)!.label;
    setStatus(erase ? `Cleared ${label} bar ${bar + 1}.` : `Added ${LOOP_BY_ID[id].name} to ${label} bar ${bar + 1}.`);
  }
  /** Turns drums on in a bar with a pattern, or off. */
  function writeDrum(bar: number, pattern: number, erase: boolean) {
    if (!canEdit) return;
    const b = latest.current;
    const on = b.drumOn[bar], same = patternAt(b, bar) === pattern;
    if ((erase && !on) || (!erase && on && same)) return;
    edit(next => {
      next.drumOn[bar] = !erase;
      if (!erase && next.drumPattern) next.drumPattern[bar] = pattern;
    });
    setStatus(erase ? `Drums off in bar ${bar + 1}.` : `Drum pattern ${PATTERN_LETTERS[pattern]} in bar ${bar + 1}.`);
  }
  function toggleCell(lane: LaneId, bar: number) {
    const sound = selectedSound(lane);
    if (sound) writeCell(lane, bar, sound.id, !!latest.current.place[lane][String(bar)]);
  }
  const drumErases = (bar: number) => latest.current.drumOn[bar] && patternAt(latest.current, bar) === currentRef.current;
  function paint(lane: LaneId | 'drums', bar: number, pointer: number) {
    const stroke = brush.current;
    if (!stroke || stroke.lane !== lane || stroke.pointer !== pointer || stroke.visited.has(bar)) return;
    stroke.visited.add(bar);
    if (lane === 'drums') writeDrum(bar, Number(stroke.id), stroke.erase);
    else writeCell(lane, bar, stroke.id, stroke.erase);
  }
  const paintRef = useRef(paint); paintRef.current = paint;
  useEffect(() => {
    const end = () => { brush.current = null; };
    const move = (event: PointerEvent) => {
      if (!brush.current || event.pointerType !== 'touch') return;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-arrangement-lane]');
      if (target) paintRef.current(target.dataset.arrangementLane as LaneId | 'drums', Number(target.dataset.bar), event.pointerId);
    };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); window.addEventListener('blur', end);
    window.addEventListener('pointermove', move);
    return () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); window.removeEventListener('blur', end); window.removeEventListener('pointermove', move); };
  }, []);
  const toggleTransport = () => { if (active) stopAll(); else void playBeat(playKey, latest.current); };
  const transportRef = useRef(toggleTransport); transportRef.current = toggleTransport;
  useEffect(() => {
    let held = false;
    const typing = (event: KeyboardEvent) => event.target instanceof Element && !!event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Space' && event.repeat && held) { event.preventDefault(); event.stopPropagation(); return; }
      if (event.code !== 'Space' || typing(event) || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      held = true; event.preventDefault(); event.stopPropagation(); transportRef.current();
    };
    const up = (event: KeyboardEvent) => { if (event.code === 'Space' && held) { held = false; event.preventDefault(); event.stopPropagation(); } };
    const blur = () => { held = false; };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', blur); };
  }, []);
  const toggleStep = async (row: DrumRow, i: number) => {
    const on = !patternRef(latest.current, current)[row][i];
    edit(next => { patternRef(next, current)[row][i] = on ? 1 : 0; });
    if (on && canEdit) { await engine.unlock(); engine.hit(latest.current.kit, row); }
  };
  const pickKit = async (kit: KitId) => {
    if (kit === latest.current.kit) return;
    edit(next => { next.kit = kit; });
    if (canEdit) { await engine.unlock(); engine.hit(kit, 'kick'); }
  };
  const loadGroove = () => edit(next => { const groove = KITS.find(kit => kit.id === next.kit)!.groove; const target = patternRef(next, current); for (const row of DRUM_ROWS) target[row.id] = Array.from({ length: count }, (_, i) => count === 8 ? groove[row.id][i] : i % 2 === 0 ? groove[row.id][i / 2] : 0); });
  const clearDrums = () => edit(next => { const target = patternRef(next, current); for (const row of DRUM_ROWS) target[row.id] = Array(count).fill(0); });
  const newPattern = () => {
    if (!canEdit || patterns.length >= MAX_DRUM_PATTERNS) return;
    const added = addPattern(latest.current, current);
    replaceBeat(added.beat); setEditingPattern(added.index);
    setStatus(`Pattern ${PATTERN_LETTERS[added.index]} is a copy of ${PATTERN_LETTERS[current]}. Edit it below, then click drum bars to place it.`);
  };
  const deletePattern = () => {
    if (!canEdit || !multi) return;
    replaceBeat(removePattern(latest.current, current)); setEditingPattern(Math.max(0, current - 1));
    setStatus(`Deleted pattern ${PATTERN_LETTERS[current]}. Its bars now play pattern A.`);
  };
  const hasPlaced = Object.values(beat.place).some(bars => Object.keys(bars).length);
  const editingSteps = patterns[current];

  return (
    <section className="panel studio" aria-label="Beat studio">
      {banner && <div className="studio-banner">{banner}</div>}
      <div className="studio-transport">
        <div className="row">
          <button type="button" className={`btn ${playing ? 'btn-dark' : 'btn-primary'} btn-play`} onClick={toggleTransport} aria-label={active ? 'Stop beat' : 'Play beat'} aria-pressed={playing}>{active ? <StopIcon /> : <PlayIcon />}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!active} onClick={() => toggleStudioPlayback(playKey, latest.current)} aria-label={paused ? 'Resume beat' : 'Pause beat'}>{paused ? <PlayIcon /> : <PauseIcon />}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={stopAll} aria-label="Stop beat and return to start"><StopIcon /></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => restartBeat(playKey, latest.current)}>⟲ From bar 1</button>
          <span className="hint"><kbd>Space</kbd> play / stop</span>
          <span className="chip-mono" role="status">{paused ? 'Paused' : playing ? 'Playing' : 'Ready'} · Bar {active && liveBar >= 0 ? liveBar + 1 : 1}/{BARS}</span>
        </div>
        <div className="row">{actions}</div>
      </div>
      <div className="studio-status">
        <strong>{loopsTitle}</strong>
        {!canEdit ? <span className="hint">Submitted · Keep editing to change your beat.</span>
          : <span className="hint" role="status">{status || (hasPlaced ? 'Click a filled box to remove it, or drag across a row to paint.' : 'Tap a sound to hear and pick it, then click or drag across the grid to place it.')}{!status && loopsHint ? ` · ${loopsHint}` : ''}</span>}
      </div>
      <div className="scroll-x arrangement" style={{ '--arrangement-bars': BARS } as CSSProperties}>
        <div className="grid-row"><div className="lane-sounds sounds-heading">Sounds · tap to hear · click a bar number to play from it</div>{Array.from({ length: BARS }, (_, bar) => <button key={bar} type="button" className="bar-head" data-live={active && liveBar === bar}
          aria-label={`Play from bar ${bar + 1}`} title={`Play from bar ${bar + 1}`} onClick={() => { void seekBeat(playKey, latest.current, bar * BAR_SECONDS); }}>{bar + 1}</button>)}</div>
        {LANES.map(lane => {
          const chosen = selectedSound(lane.id);
          return <div key={lane.id} className="grid-row sound-row" role="group" aria-label={`${lane.label} lane`}>
            <div className="lane-sounds" style={{ '--lane-color': lane.color, '--lane-tint': lane.tint } as CSSProperties}>
              <strong className="lane-label"><span className="dot" style={{ background: lane.color }} />{lane.label}</strong>
              <div className="sound-pills">{sounds(lane.id).map(loop => <button key={loop.id} type="button" className="sound-pill" draggable={canEdit} aria-label={`Select and preview ${loop.name}`} title={loop.name} aria-pressed={chosen?.id === loop.id}
                onClick={async () => {
                  setSelected(current => ({ ...current, [lane.id]: loop.id }));
                  // Never audition on top of playback; the sound is just selected.
                  if (playing) { setStatus(`Selected ${loop.name}. Previews are muted while your beat plays.`); return; }
                  await engine.unlock(); void engine.previewLoop(loop.id);
                }}
                onDragStart={event => { setDragId(loop.id); event.dataTransfer.setData('text/plain', loop.id); event.dataTransfer.effectAllowed = 'copy'; }} onDragEnd={() => setDragId(null)}>
                <span>{loopLabel(loop)}</span><span className="mini-wave" aria-hidden="true">{(PEAKS[loop.id] || []).filter((_, i) => i % 3 === 0).map((value, i) => <i key={i} style={{ height: `${Math.max(12, value * 100)}%` }} />)}</span>
              </button>)}</div>
            </div>
            {Array.from({ length: BARS }, (_, bar) => {
              const id = beat.place[lane.id][String(bar)], def = id ? LOOP_BY_ID[id] : undefined;
              return <button key={bar} type="button" className="arrangement-cell" data-arrangement-lane={lane.id} data-bar={bar} data-filled={!!def} data-live={active && liveBar === bar}
                style={{ '--lane-color': lane.color, '--lane-tint': lane.tint } as CSSProperties} disabled={!canEdit || !chosen}
                aria-label={def ? `Remove ${def.name} from ${lane.label} bar ${bar + 1}` : `Place ${chosen?.name || 'sound'} in ${lane.label} bar ${bar + 1}`}
                title={`${def?.name || chosen?.name || lane.label} · ${lane.label} bar ${bar + 1}${def ? ' · click to remove' : ' · click to add'}`} aria-pressed={!!def}
                onPointerDown={event => {
                  if (event.button !== 0 || !canEdit || !chosen) return;
                  event.preventDefault(); event.currentTarget.focus({ preventScroll: true });
                  try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
                  brush.current = { lane: lane.id, erase: !!latest.current.place[lane.id][String(bar)], id: chosen.id, pointer: event.pointerId, visited: new Set() };
                  paint(lane.id, bar, event.pointerId);
                }}
                onPointerEnter={event => { if (event.buttons & 1 || event.pointerType === 'touch') paint(lane.id, bar, event.pointerId); }}
                onClick={event => { if (event.detail === 0) toggleCell(lane.id, bar); }}
                onDragOver={event => { if (canEdit && dragId && LOOP_BY_ID[dragId]?.lane === lane.id) event.preventDefault(); }}
                onDrop={event => { event.preventDefault(); const dropped = event.dataTransfer.getData('text/plain') || dragId; if (dropped) writeCell(lane.id, bar, dropped, false); setDragId(null); }}>
                {def ? loopLabel(def) : '+'}
              </button>;
            })}
          </div>;
        })}
        <div className="grid-row sound-row" role="group" aria-label="Drums per bar">
          <div className="lane-sounds" style={{ '--lane-color': DRUM_LANE.color, '--lane-tint': DRUM_LANE.tint } as CSSProperties}>
            <strong className="lane-label"><span className="dot" style={{ background: 'var(--ink)' }} />Drums</strong>
            {multi && <div className="sound-pills" role="group" aria-label="Drum patterns">{patterns.map((_, i) => <button key={i} type="button" className="sound-pill pattern-pill" draggable={canEdit} aria-pressed={current === i}
              aria-label={`Select drum pattern ${PATTERN_LETTERS[i]}`} title={`Pattern ${PATTERN_LETTERS[i]} · click to edit and place, or drag onto a bar`}
              onClick={() => setEditingPattern(i)}
              onDragStart={event => { setDragId(`pattern:${i}`); event.dataTransfer.setData('text/plain', `pattern:${i}`); event.dataTransfer.effectAllowed = 'copy'; }} onDragEnd={() => setDragId(null)}>{PATTERN_LETTERS[i]}</button>)}</div>}
          </div>
          {beat.drumOn.map((on, bar) => {
            const index = patternAt(beat, bar);
            return <button key={bar} type="button" className="arrangement-cell drum-cell" data-arrangement-lane="drums" data-bar={bar} data-filled={on} data-live={active && liveBar === bar} data-editing={multi && on && index === current}
              style={{ '--lane-color': DRUM_LANE.color, '--lane-tint': DRUM_LANE.tint } as CSSProperties} disabled={!canEdit} aria-pressed={on}
              aria-label={on ? `Drums in bar ${bar + 1}${multi ? `, pattern ${PATTERN_LETTERS[index]}` : ''}` : `Drums off in bar ${bar + 1}`}
              title={on ? `Bar ${bar + 1}${multi ? ` · pattern ${PATTERN_LETTERS[index]}` : ''} · click to ${multi && index !== current ? `switch to ${PATTERN_LETTERS[current]}` : 'turn off'}` : `Bar ${bar + 1} · click to add drums`}
              onPointerDown={event => {
                if (event.button !== 0 || !canEdit) return;
                event.preventDefault(); event.currentTarget.focus({ preventScroll: true });
                try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
                brush.current = { lane: 'drums', erase: drumErases(bar), id: String(current), pointer: event.pointerId, visited: new Set() };
                paint('drums', bar, event.pointerId);
              }}
              onPointerEnter={event => { if (event.buttons & 1 || event.pointerType === 'touch') paint('drums', bar, event.pointerId); }}
              onClick={event => { if (event.detail === 0) writeDrum(bar, current, drumErases(bar)); }}
              onDragOver={event => { if (canEdit && dragId?.startsWith('pattern:')) event.preventDefault(); }}
              onDrop={event => { event.preventDefault(); const dropped = event.dataTransfer.getData('text/plain') || dragId || ''; if (dropped.startsWith('pattern:')) writeDrum(bar, Number(dropped.slice(8)), false); setDragId(null); }}>
              {on ? (multi ? PATTERN_LETTERS[index] : '●') : '+'}
            </button>;
          })}
        </div>
      </div>
      <div className="drums" aria-label="Drums">
        <div className="kits">
          <h2>Drum kit</h2>
          <div className="kit-grid">
            {KITS.map((k, i) => (
              <button key={k.id} type="button" className="kit" aria-pressed={beat.kit === k.id} disabled={!canEdit} onClick={() => pickKit(k.id)}>
                <span className="num">{i + 1}</span><span className="nm">{k.label}</span><span className="led" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        <div className="seq" style={{ '--drum-steps': count, '--drum-gap': count === 16 ? '4px' : '6px' } as CSSProperties}>
          <div className="seq-head">
            <h2>{multi ? `Drum pattern ${PATTERN_LETTERS[current]}` : 'Drum loop'} · {count} steps</h2>
            {multi && <div className="row pattern-tabs" role="group" aria-label="Pattern to edit">{patterns.map((_, i) => <button key={i} type="button" className={`btn btn-sm ${current === i ? 'btn-dark' : 'btn-ghost'}`} aria-pressed={current === i} onClick={() => setEditingPattern(i)} aria-label={`Edit pattern ${PATTERN_LETTERS[i]}`}>{PATTERN_LETTERS[i]}</button>)}</div>}
            <div className="row">
              {([8, 16] as const).map(n => <button key={n} type="button" className={`btn btn-sm ${count === n ? 'btn-dark' : 'btn-ghost'}`} aria-pressed={count === n} disabled={!canEdit} onClick={() => onChange(resizeDrums(beat, n))}>{n} steps</button>)}
              <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit} onClick={loadGroove}>Kit groove</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit} onClick={clearDrums}>Clear</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit || patterns.length >= MAX_DRUM_PATTERNS} onClick={newPattern} title={`Copy this pattern as a variation (up to ${MAX_DRUM_PATTERNS})`}>+ New pattern</button>
              {multi && <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit} onClick={deletePattern}>Delete {PATTERN_LETTERS[current]}</button>}
            </div>
          </div>
          <span className="hint seq-hint">{multi
            ? `Editing ${PATTERN_LETTERS[current]}. Click Drums bars above to place it, or drag a pattern letter onto a bar. ${patterns.length}/${MAX_DRUM_PATTERNS} patterns.`
            : 'One bar of drums that repeats wherever Drums is on above. Want a fill or a switch-up? Add a new pattern.'}</span>
          {DRUM_ROWS.map((r) => (
            <div key={r.id} className="seq-row" role="group" aria-label={r.label}>
              <div className="lane-label">{r.label}</div>
              {editingSteps[r.id].map((v, i) => (
                <button key={i} type="button" className="pad" disabled={!canEdit}
                  data-live={active && liveStep === i && beat.drumOn[liveBar] && patternAt(beat, liveBar) === current} data-beat={i % 4 === 0}
                  aria-pressed={!!v} aria-label={`${r.label} step ${i + 1}`} onClick={() => toggleStep(r.id, i)}>
                  <span className={v ? 'on' : 'off'} style={v ? { background: r.color } : undefined} />
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
