'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getEngine } from '@/lib/audio';
import { cloneBeat, normalizeBeat } from '@/lib/beat';
import { LANES, LOOP_BY_ID, SLOTS, SLOT_BY_ID, SURVEY_URL, type LoopDef, type SlotId } from '@/lib/config';
import { collaborationGroups, normalizeTags, joinedSlots, matchupsFor, pairKey, playerName, standings, type Standing } from '@/lib/game';
import type { RoomStore } from '@/lib/store';
import type { Beat, RoomState } from '@/lib/types';
import { useSyncedBeat } from '@/lib/useSyncedBeat';
import { BeatPlayer, stopAll } from './Playback';
import { Studio } from './Studio';
import { CheckIcon, PlayIcon } from './Icons';
import { battleSample } from '@/lib/battle';
import { playerBank } from '@/lib/packs';
import type { SongPreview as Preview } from '@/lib/songs';
import { tasteFit } from '@/lib/matching';
import { BattleInstructions } from './PhaseInstructions';
import { SongEmbed, SongSearch } from './SongPreview';
import { feedbackFor, submissionLetters, votePatch, votingBeat } from '@/lib/voting';

type P = { room: RoomState; slot: SlotId };
type PS = P & { store: RoomStore };

const LANE_COLOR = Object.fromEntries(LANES.map((l) => [l.id, l.color]));

function SeatChip({ room, slot }: P) {
  return <span className="chip"><span className="dot" style={{ background: SLOT_BY_ID[slot].color }} />{playerName(room, slot)}</span>;
}

/** Click-to-hear list of loops (lobby). */
function LoopList({ loops }: { loops: LoopDef[] }) {
  const engine = getEngine();
  useEffect(() => { engine.loadLoops(loops.map((l) => l.id)); }, [engine, loops]);
  return (
    <div className="loop-list">
      {loops.map((l) => (
        <button key={l.id} type="button" className="card row" style={{ justifyContent: 'space-between', textAlign: 'left', padding: '10px 12px' }}
          onClick={async () => { await engine.unlock(); engine.previewLoop(l.id); }} aria-label={`Preview ${l.name}`}>
          <span className="row" style={{ gap: 8 }}><span className="dot" style={{ background: LANE_COLOR[l.lane] }} /><strong>{l.name}</strong></span>
          <PlayIcon />
        </button>
      ))}
    </div>
  );
}

export function Lobby({ room, slot }: P) {
  const bank = playerBank(room.players[slot], slot, room);
  const joined = joinedSlots(room);
  return (
    <div className="split">
      <div className="col">
        <section className="panel">
          <h1 className="hello">You’re in, {playerName(room, slot)}.</h1>
          <p className="hint" style={{ fontSize: 14 }}>{joined.length} of {SLOTS.length} players here. The battle starts when the host is ready. Grab headphones and get to know your sounds.</p>
          <div className="row" style={{ marginTop: 10 }}>{joined.map((s) => <SeatChip key={s} room={room} slot={s} />)}</div>
        </section>
        <BattleInstructions />
      </div>
      <section className="panel fill">
        <div className="panel-head"><h2>Your sounds</h2><span className="hint">Everyone shares the main sample. {room.battle ? 'Your pack is unique to you this battle.' : 'Start a new battle to get unique packs.'}</span></div>
        <div className="scroll-y"><LoopList loops={[...battleSample(room).loops, ...bank.loops]} /></div>
      </section>
    </div>
  );
}

export function TasteDrop({ room, store, slot }: PS) {
  const mine = room.players[slot]?.taste;
  const [tags, setTags] = useState<string[]>(mine?.tags || ['', '']);
  const [preview, setPreview] = useState<Preview | undefined>(mine?.preview?.provider === 'spotify' ? mine.preview : undefined);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(!mine);
  const [error, setError] = useState('');
  // Similar artists and subgenres for the picked song's lead artist, used by matching.
  const profile = useRef<{ url: string; done: Promise<Preview | undefined> } | null>(null);
  const [profiling, setProfiling] = useState(false);
  const pick = (picked: Preview | undefined) => {
    setPreview(picked); setError('');
    profile.current = null;
    const lead = picked?.leadArtist || picked?.artist?.split(',')[0];
    if (!picked || !lead || picked.similar) return;
    setProfiling(true);
    const done = fetch(`/api/artist-profile?artist=${encodeURIComponent(lead)}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data || profile.current?.url !== picked.url) return undefined;
        const enriched: Preview = { ...picked, leadArtist: String(data.leadArtist || lead).slice(0, 200),
          ...(Array.isArray(data.genres) && data.genres.length ? { genres: data.genres.slice(0, 8) } : {}),
          ...(Array.isArray(data.similar) && data.similar.length ? { similar: data.similar.slice(0, 25) } : {}) };
        setPreview(current => current?.url === picked.url ? enriched : current);
        return enriched;
      })
      .catch(() => undefined)
      .finally(() => { if (profile.current?.url === picked.url) setProfiling(false); });
    profile.current = { url: picked.url, done };
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) { setError('Search for your song and select it from the Spotify results.'); return; }
    const normalized = normalizeTags(tags);
    if (normalized.length !== 2) { setError('Write two different vibe tags.'); return; }
    setSaving(true);
    try {
      // Give the artist lookup a moment to finish; save without it if it is slow.
      const pending = profile.current?.url === preview.url ? profile.current.done : undefined;
      const enriched = pending ? await Promise.race([pending, new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), 4000))]) : undefined;
      const chosen = enriched || preview;
      await store.update({ [`players.${slot}.taste`]: { song: chosen.title.slice(0, 100), tags: normalized, preview: chosen } });
      setEditing(false);
    } catch (err) { setError(err instanceof Error && err.message ? err.message : 'Your taste could not be saved. Please try again.'); }
    finally { setSaving(false); }
  };
  const wall = joinedSlots(room).filter((s) => room.players[s]?.taste);
  return (
    <div className="split">
      <section className="panel fill">
        {editing ? (
          <form className="stack scroll-y" style={{ gap: 16 }} onSubmit={save} noValidate>
            <h2 style={{ fontSize: 18 }}>Drop one song that defines your taste</h2>
            <SongSearch picked={preview} onPick={pick} />
            {preview && <p className="hint" style={{ margin: 0 }} aria-live="polite">{profiling ? 'Finding artists with a similar sound…' : preview.genres?.length || preview.similar?.length ? `Matching will also look at ${[preview.genres?.slice(0, 2).join(', '), preview.similar?.length ? `artists like ${preview.similar.slice(0, 2).join(' and ')}` : ''].filter(Boolean).join(' · ')}.` : ''}</p>}
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 10 }}>
              <legend style={{ fontWeight: 600, marginBottom: 4 }}>Describe the vibe in your own words</legend>
              <span className="hint">Two short tags, like “late night” or “bouncy”. Your Flip Back partner is matched by these, plus your artist’s sound: similar artists and shared genres or subgenres.</span>
              <div className="row" style={{ flexWrap: 'nowrap' }}>{[0, 1].map(i => <div className="field grow" key={i}>
                <label htmlFor={`vibe-${i}`}>Vibe {i + 1}</label>
                <input id={`vibe-${i}`} className="input" maxLength={30} value={tags[i] || ''} placeholder={i === 0 ? 'e.g. late night' : 'e.g. bouncy'}
                  onChange={e => { setTags(current => [0, 1].map(j => j === i ? e.target.value : current[j] || '')); setError(''); }} />
              </div>)}</div>
            </fieldset>
            {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
            <div><button type="submit" className="btn btn-primary" disabled={saving || !preview}>{saving ? 'Saving…' : 'Drop it on the wall'}</button></div>
          </form>
        ) : (
          <div className="stack">
            <span className="row ok" style={{ gap: 6 }}><CheckIcon /> Your taste is on the wall.</span>
            <SongEmbed preview={mine?.preview} />
            <div className="row" style={{ gap: 6 }}>{mine?.tags.map(tg => <span key={tg} className="tag tag-sm">{tg}</span>)}</div>
            <p className="hint" style={{ margin: 0 }}>Your Flip Back partner is matched by these tags and your song. Play others’ picks on the wall while you wait.</p>
            <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Change</button></div>
          </div>
        )}
      </section>
      <section className="panel fill">
        <div className="panel-head"><h2>Taste wall</h2><span className="hint">{wall.length} of {joinedSlots(room).length} dropped</span></div>
        <div className="scroll-y">
          {!wall.length && <p className="hint">Nobody has dropped a song yet. Be the first.</p>}
          <div className="wall-grid">
            {wall.map((s) => {
              const t = room.players[s]!.taste!;
              return (
                <div key={s} className="card stack wall-card" data-me={s === slot}>
                  <SeatChip room={room} slot={s} />
                  {t.preview ? <SongEmbed preview={t.preview} /> : <strong>{t.song}</strong>}
                  <div className="row" style={{ gap: 6 }}>{t.tags.map((tg) => <span key={tg} className="tag tag-sm">{tg}</span>)}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

export function Vote({ room, store, slot }: PS) {
  const matchups = useMemo(() => matchupsFor(room, slot), [room, slot]);
  const letters = useMemo(() => submissionLetters(room), [room.voting, room.battle?.id]);
  const votes = room.players[slot]?.votes || {};
  const nextIdx = matchups.findIndex(([a, b]) => !votes[pairKey(a, b)]);
  const [viewIdx, setViewIdx] = useState<number | null>(null);
  const [pending, setPending] = useState<{ idx: number; slot: SlotId } | null>(null);
  const [voteError, setVoteError] = useState('');
  const [comments, setComments] = useState<Partial<Record<SlotId, string>>>({ ...room.players[slot]?.comments });
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const idx = pending?.idx ?? viewIdx ?? (nextIdx === -1 ? matchups.length : nextIdx);
  useEffect(() => () => stopAll(), []);

  if (matchups.length === 0) {
    if (room.voting && room.voting.slots.length >= 3) return <section className="panel big-center"><h1>Voting is underway</h1><p>Your beat wasn’t among the eligible submissions when voting started, so you have no assigned matchups this round. You can join the remix afterward.</p></section>;
    return <section className="panel big-center"><h1>Not enough beats to vote on yet</h1><p>Voting needs at least 3 submitted beats. Hang tight.</p></section>;
  }
  if (idx >= matchups.length) {
    return (
      <section className="panel big-center">
        <h1>All {matchups.length} votes in</h1>
        <p>Your votes and comments are saved. Creators will see your feedback and name after the reveal.</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewIdx(0)}>Review my votes</button>
      </section>
    );
  }
  const [a, b] = matchups[idx];
  const key = pairKey(a, b);
  const picked = pending?.slot ?? votes[key];
  const letter = (s: SlotId) => letters[s] || '?';
  const choose = async (w: SlotId) => {
    if (busy.current) return;
    busy.current = true;
    stopAll(); setVoteError(''); setPending({ idx, slot: w });
    try {
      await Promise.all([
        store.update(votePatch(room, slot, a, b, w, comments)),
        new Promise(resolve => setTimeout(resolve, 750)),
      ]);
      if (mounted.current) setViewIdx(null);
    } catch {
      if (mounted.current) setVoteError('Your vote could not be saved. Please try again.');
    } finally {
      busy.current = false;
      if (mounted.current) setPending(null);
    }
  };
  return (
    <section className="panel fill vote-panel">
      <div className="panel-head">
        <h2>Matchup {idx + 1} of {matchups.length}: Beat {letter(a)} vs Beat {letter(b)}</h2>
        <span className="hint">Each beat keeps its letter for the whole vote. Names stay hidden until the reveal. Comments are optional and save with your pick.</span>
      </div>
      <div className="versus">
        {([a, b] as SlotId[]).map((s) => (
          <div key={s} className="choice" data-picked={picked === s}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <span className="beat-letter" aria-hidden="true">{letter(s)}</span>
              <h3>Beat {letter(s)}</h3>
            </div>
            <BeatPlayer id={`vote-${key}-${s}`} beat={votingBeat(room, s)} label={`Beat ${letter(s)}`} big />
            <div className="field">
              <label htmlFor={`comment-${s}`}>A note for Beat {letter(s)}’s creator</label>
              <textarea id={`comment-${s}`} className="comment-input" rows={3} maxLength={280} disabled={!!pending} value={comments[s] ?? ''}
                placeholder="What stood out? Try “I felt…” or “One thing you could try…”"
                onChange={e => setComments(current => ({ ...current, [s]: e.target.value }))} />
              <span className="hint">{(comments[s] || '').length}/280 · {room.players[slot]?.comments?.[s] ? 'Previously saved; you can update it.' : 'Saves when you pick a beat.'}</span>
            </div>
            <button type="button" disabled={!!pending} className={`btn vote-pick ${picked === s ? 'vote-picked' : ''} ${pending?.slot === s ? 'vote-confirm' : ''}`} onClick={() => choose(s)}>
              {picked === s ? '✓ Picked' : `Pick Beat ${letter(s)}`}
            </button>
          </div>
        )).reduce<React.ReactNode[]>((acc, el, i) => (i === 0 ? [el] : [...acc, <span key="vs" className="vs" aria-hidden="true">VS</span>, el]), [])}
      </div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'space-between', minHeight: 36 }}>
        <span>
          {pending && <span className="ok" role="status">Beat {letter(pending.slot)} selected. Saving your vote…</span>}
          {voteError && <span className="error" role="alert">{voteError}</span>}
        </span>
        {viewIdx !== null && <span className="row">
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!pending || idx === 0} onClick={() => setViewIdx(idx - 1)}>Previous</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!pending} onClick={() => setViewIdx(idx + 1 >= matchups.length ? null : idx + 1)}>Next</button>
        </span>}
      </div>
    </section>
  );
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** A submission on the leaderboard. Clicking it shows the voters’ comments underneath. */
function Submission({ room, row, slot, open, onToggle, idPrefix, podium }: { room: RoomState; row: Standing; slot?: SlotId; open: boolean; onToggle: () => void; idPrefix: string; podium?: boolean }) {
  const feedback = feedbackFor(room, row.slot);
  const name = playerName(room, row.slot);
  const commentsId = `${idPrefix}-comments-${row.slot}`;
  return <article className={`submission ${podium ? 'submission-podium' : ''}`} data-me={row.slot === slot} data-open={open} onClick={onToggle}>
    <div className="submission-top">
      {!podium && <span className="pos">{row.rank}</span>}
      <span className="row" style={{ gap: 6, minWidth: 0 }}><SeatChip room={room} slot={row.slot} />{row.slot === slot && <span className="hint">you</span>}</span>
      <strong className="points">{row.points} pts</strong>
    </div>
    <div className="submission-player" onClick={e => e.stopPropagation()}><BeatPlayer id={`${idPrefix}-${row.slot}`} beat={votingBeat(room, row.slot)} label={`${name}’s beat`} /></div>
    <button type="button" className="comments-toggle" aria-expanded={open} aria-controls={commentsId} onClick={e => { e.stopPropagation(); onToggle(); }}>
      💬 {feedback.length ? `${feedback.length} comment${feedback.length === 1 ? '' : 's'}` : 'No comments'} · {open ? 'click to hide' : 'click to read'}
    </button>
    {open && <div id={commentsId} className="comments" onClick={e => e.stopPropagation()}>
      {feedback.length ? feedback.map(note => <div key={note.author} className="comment">
        <SeatChip room={room} slot={note.author} /><p className="feedback-text">{note.text}</p>
      </div>) : <p className="hint" style={{ margin: 0 }}>No comments were left on this submission.</p>}
    </div>}
  </article>;
}

/** Game-show podium for the top three (blocks rise 3rd → 2nd → 1st), then everyone else. 100 points per win. */
export function Leaderboard({ room, slot, idPrefix = 'reveal' }: { room: RoomState; slot?: SlotId; idPrefix?: string }) {
  const rows = standings(room);
  const [open, setOpen] = useState<SlotId | null>(null);
  const toggle = (s: SlotId) => setOpen(current => current === s ? null : s);
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const order = [top[1], top[0], top[2]].filter(Boolean) as Standing[];
  const openTop = top.find(row => row.slot === open);
  const feedback = openTop ? feedbackFor(room, openTop.slot) : [];
  return <div className="leaderboard">
    <div className="podium-stage">
      <div className="podium" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }}>
        {order.map(row => {
          // Block height follows podium position; the medal shows the real (shared) rank.
          const place = rows.indexOf(row) + 1;
          const medal = Math.min(row.rank, 3);
          const count = feedbackFor(room, row.slot).length;
          const name = playerName(room, row.slot);
          return <div key={row.slot} className="podium-col" data-place={place} data-open={open === row.slot} data-me={row.slot === slot} onClick={() => toggle(row.slot)}>
            <div className="podium-name">
              <span className="dot" style={{ background: SLOT_BY_ID[row.slot].color }} />
              <span className="truncate">{name}</span>{row.slot === slot && <span className="podium-you">you</span>}
            </div>
            <div className="podium-block">
              <span className="podium-medal" data-medal={medal} aria-label={`${ordinal(row.rank)} place`}>{row.rank}</span>
              <span className="podium-points"><strong>{row.points}</strong> pts</span>
              <div className="podium-play" onClick={e => e.stopPropagation()}><BeatPlayer id={`${idPrefix}-${row.slot}`} beat={votingBeat(room, row.slot)} label={`${name}’s beat`} /></div>
              <button type="button" className="comments-toggle" aria-expanded={open === row.slot} aria-controls={`${idPrefix}-podium-comments`} onClick={e => { e.stopPropagation(); toggle(row.slot); }}>
                💬 {count ? `${count} comment${count === 1 ? '' : 's'}` : 'No comments'} · {open === row.slot ? 'hide' : 'click to read'}
              </button>
            </div>
          </div>;
        })}
      </div>
      {openTop && <div id={`${idPrefix}-podium-comments`} className="podium-comments">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>Comments on {playerName(room, openTop.slot)}’s beat</strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>Close</button>
        </div>
        {feedback.length ? feedback.map(note => <div key={note.author} className="comment">
          <SeatChip room={room} slot={note.author} /><p className="feedback-text">{note.text}</p>
        </div>) : <p className="hint" style={{ margin: 0 }}>No comments were left on this submission.</p>}
      </div>}
    </div>
    {!!rest.length && <div className="rest-list">
      {rest.map(row => <Submission key={row.slot} room={room} row={row} slot={slot} open={open === row.slot} onToggle={() => toggle(row.slot)} idPrefix={idPrefix} />)}
    </div>}
  </div>;
}

export function Reveal({ room, slot }: P) {
  return (
    <section className="panel fill">
      <div className="panel-head"><h2>Results</h2><span className="hint">Every matchup win is worth 100 points. Click a submission to read its comments.</span></div>
      <div className="scroll-y"><Leaderboard room={room} slot={slot} /></div>
      <p className="hint" style={{ margin: '10px 0 0' }}>Next: Flip Back. You’ll be paired with someone whose taste matches yours to finish each other’s beats.</p>
    </section>
  );
}

function MatchLine({ room, slot, partner }: P & { partner: SlotId }) {
  const fit = tasteFit(room, slot, partner);
  const t = room.players[partner]?.taste;
  return <span className="row" style={{ gap: 8 }}>
    <span className="hint" style={{ textTransform: 'uppercase', letterSpacing: '.6px', fontWeight: 600 }}>Your match</span>
    <SeatChip room={room} slot={partner} />
    {t && <span className="hint">dropped <strong>{t.song}</strong></span>}
    <span className="hint">· {fit.reasons.join(' · ') || 'A chance to try something new.'}</span>
  </span>;
}

export function FlipBack({ room, store, slot }: PS) {
  const partner = room.pairs?.[slot];
  if (!partner) {
    return <section className="panel big-center"><h1>Finding your match…</h1><p>Matching runs automatically from your vibe tags. At least two players are needed.</p></section>;
  }
  return <FlipEditor key={partner} room={room} store={store} slot={slot} partner={partner} />;
}

function FlipEditor({ room, store, slot, partner }: PS & { partner: SlotId }) {
  const mine = room.players[slot]?.flip;
  const original = normalizeBeat(room.players[partner]?.beat);
  const start = mine && mine.of === partner ? normalizeBeat(mine.beat) : cloneBeat(original);
  const [edits, setEdits] = useState(mine && mine.of === partner ? mine.edits : 0);
  const done = !!(mine && mine.of === partner && mine.done);
  const editsRef = useRef(edits);
  editsRef.current = edits;
  const [beat, setBeat, replace, cancelSave] = useSyncedBeat(start, (b) => store.update({ [`players.${slot}.flip`]: { of: partner, beat: b, edits: editsRef.current, done: false } }, room.battle?.id), done ? undefined : `flipthis.draft.${room.lobby?.code || 'demo'}.${room.battle?.id || 'legacy'}.${slot}.flip.${partner}`);
  const bank = playerBank(room.players[slot], slot, room);

  const onChange = (b: Beat) => { editsRef.current += 1; setEdits(editsRef.current); setBeat(b); };
  const resetAll = () => { setEdits(0); editsRef.current = 0; replace(cloneBeat(original)); store.update({ [`players.${slot}.flip`]: { of: partner, beat: original, edits: 0, done: false } }); };
  const finish = () => { stopAll(); cancelSave(); store.update({ [`players.${slot}.flip`]: { of: partner, beat, edits, done: true } }); };

  const actions = done ? (
    <><span className="ok row" style={{ gap: 6 }}><CheckIcon /> Sent to {playerName(room, partner)}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => store.update({ [`players.${slot}.flip.done`]: false })}>Keep editing</button></>
  ) : (
    <><span className="edits" aria-live="polite">{edits} edits · unlimited</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={edits === 0} onClick={resetAll}>Undo all</button>
      <button type="button" className="btn btn-dark btn-sm" onClick={finish}>Done</button></>
  );

  return (
    <Studio playKey={`flip-${slot}`} beat={beat} onChange={onChange} canEdit={!done} actions={actions}
      banner={<MatchLine room={room} slot={slot} partner={partner} />}
      loops={[...battleSample(room).loops, ...bank.loops, ...Object.values(original.place).flatMap(bars => Object.values(bars)).map(id => LOOP_BY_ID[id]).filter(Boolean)]} loopsTitle={`Flip ${playerName(room, partner)}’s beat`}
      loopsHint="Add your sounds to their beat. Press Done when you’re ready." />
  );
}

export function TeamUp({ room, store, slot }: PS) {
  const partner = room.pairs?.[slot];
  useEffect(() => () => stopAll(), []);
  if (!partner) return <section className="panel big-center"><h1>No partner this round</h1><p>Odd numbers happen. You’ll be first in line next battle.</p></section>;
  const incoming = joinedSlots(room).find(s => room.pairs?.[s] === slot);
  const incomingName = incoming ? playerName(room, incoming) : 'Your collaborator';
  const theirFlip = incoming ? room.players[incoming]?.flip : undefined;
  const group = collaborationGroups(room).find(g => g.includes(slot)) || [slot, partner];
  const others = group.filter(s => s !== slot);
  const groupNames = others.map(s => playerName(room, s)).join(' and ');
  const waiting = others.some(s => room.players[s]?.teamUp == null);
  const allYes = group.every(s => room.players[s]?.teamUp === true);
  const myFlip = room.players[slot]?.flip;
  const mine = room.players[slot]?.teamUp;
  const name = playerName(room, partner);
  const answer = (v: boolean) => store.update({ [`players.${slot}.teamUp`]: v });

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head"><h2>Hear what you made together</h2></div>
        <div className="versus">
          <div className="choice">
            <h3>Your beat, flipped by {incomingName}</h3>
            {theirFlip && theirFlip.of === slot ? <BeatPlayer id="tu-mine" beat={normalizeBeat(theirFlip.beat)} label={`your beat flipped by ${incomingName}`} big />
              : <p className="hint" style={{ margin: 0 }}>{incomingName} hasn’t sent a flip yet.</p>}
            <span className="hint">Original:</span>
            <BeatPlayer id="tu-mine-orig" beat={normalizeBeat(room.players[slot]?.beat)} label="your original beat" />
          </div>
          <span className="vs" aria-hidden="true">+</span>
          <div className="choice">
            <h3>{name}’s beat, flipped by you</h3>
            {myFlip && myFlip.of === partner ? <BeatPlayer id="tu-theirs" beat={normalizeBeat(myFlip.beat)} label={`${name}'s beat flipped by you`} big />
              : <p className="hint" style={{ margin: 0 }}>You didn’t send a flip.</p>}
            <span className="hint">Original:</span>
            <BeatPlayer id="tu-theirs-orig" beat={normalizeBeat(room.players[partner]?.beat)} label={`${name}'s original beat`} />
          </div>
        </div>
      </section>
      <section className="panel big-center" style={{ padding: 22 }}>
        {mine === undefined || mine === null ? (
          <>
            <h1>Form a crew with {groupNames}?</h1>
            <p>A crew forms only when everyone in this remix group says yes.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => answer(true)}>Yes, form a crew</button>
              <button type="button" className="btn" onClick={() => answer(false)}>Not this time</button>
            </div>
          </>
        ) : waiting ? (
          <><h1>Answer saved</h1><p>Waiting for your collaborators to answer.</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => store.update({ [`players.${slot}.teamUp`]: null })}>Change my answer</button></>
        ) : allYes ? (
          <><h1>You, {groupNames}: a crew</h1><p>You all chose to collaborate again. Your crew chat is in the chat bubble.</p></>
        ) : (
          <><h1>No crew this time</h1><p>Thanks for trying a collaboration together.</p></>
        )}
      </section>
    </div>
  );
}

export function Done({ room, slot }: P) {
  const crews = collaborationGroups(room).filter(group => group.every(s => room.players[s]?.teamUp === true));
  return (
    <section className="panel big-center">
      <h1>That’s the battle</h1>
      <p>{crews.length ? `${crews.length} ${crews.length === 1 ? 'crew' : 'crews'} formed today.` : 'No crews formed this time, which is useful to know too.'}</p>
      <div className="stack">{crews.map(group => <div key={group.join('-')} className="row" style={{ justifyContent: 'center' }}>{group.map(s => <SeatChip key={s} room={room} slot={s} />)}</div>)}</div>
      {SURVEY_URL && <a className="btn btn-primary" href={SURVEY_URL} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Give feedback (2 min)</a>}
      <p className="hint">Thanks for playing{room.players[slot]?.name ? `, ${room.players[slot]!.name}` : ''}.</p>
    </section>
  );
}
