'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BPM, KEY_LABEL, PHASES, PHASE_LABELS, PHASE_MINUTES, SLOTS, type Phase, type SlotId } from '@/lib/config';
import { sampleBars, normalizeBeat } from '@/lib/beat';
import { everyoneSampleReady, sampleReady, automaticPairs, botComments, botFlip, botPlayer, botVotes, joinedSlots, playerName } from '@/lib/game';
import { createVoting, eligibleSlots } from '@/lib/voting';
import { clearSession, loadSession, invitePath, type Session } from '@/lib/session';
import { useNow, useRoom, type Patch } from '@/lib/store';
import type { RoomState } from '@/lib/types';
import { Chassis, PhasePills, formatClock } from '@/components/Chassis';
import { battleSample } from '@/lib/battle';
import { LobbyInvite } from '@/components/LobbyInvite';
import { Leaderboard } from '@/components/Screens';
import { SampleBriefing } from '@/components/SampleBriefing';
import { tasteFit } from '@/lib/matching';
import { botChatIsDue } from '@/lib/bots';
import { ChatDock } from '@/components/RoomChat';

const PHASE_HELP: Record<Phase, string> = {
  lobby: 'Up to 20 players join with the room invite. Demo room size is adjustable below.',
  taste: 'Everyone drops one song and 2 vibe tags. These tags pick the Flip Back pairs.',
  sample: 'Listen to the shared sample. Everyone readies up before the host starts Flip.',
  studio: 'Everyone flips the shared battle sample with their own sample bank and any drum kit.',
  vote: 'Blind votes between lettered beats. Each player judges matchups that don’t include their own beat.',
  reveal: 'Names and points are revealed. Check the Flip Back pairs before moving on.',
  flipback: 'Partners swap beats and remix freely with unlimited edits.',
  teamup: 'Partners hear both flips and privately answer: team up for the next battle?',
  done: 'Crews are shown. Point people to the feedback survey.',
};

export default function HostPage() {
  const router = useRouter();
  const { room, store, mode, error } = useRoom();
  const [session, setSession] = useState<Session | null>(null);
  const now = useNow();
  const [confirmReset, setConfirmReset] = useState(false);
  const [demoSize, setDemoSize] = useState(4);

  useEffect(() => {
    const s = loadSession();
    if (!s || s.role !== 'host') { router.replace(`/${window.location.search}`); return; }
    setSession(s);
  }, [router]);

  const botRoom = useRef(room); botRoom.current = room;
  useEffect(() => {
    if (!session || !store?.tickBots) return;
    let busy = false;
    const tick = async () => {
      const current = botRoom.current;
      if (busy || !current || !botChatIsDue(current)) return;
      busy = true;
      try { await store.tickBots!(current.battle?.id || 'legacy'); }
      catch { /* The saved schedule can retry after reconnecting. */ }
      finally { busy = false; }
    };
    void tick();
    const timer = setInterval(() => void tick(), 4000);
    return () => clearInterval(timer);
  }, [session, store]);

  const matches = useMemo(() => room ? room.pairs || automaticPairs(room) : {}, [room?.pairs, room?.players, room?.battle?.id]);

  if (!session || !room || !store) return <main className="page"><div className="chassis"><div className="panel big-center"><p>{error || 'Connecting to the room…'}</p>{error && <a className="btn btn-ghost" href={session?.roomId ? invitePath(session.roomId, session.transport) : '/'}>Return to lobby / reconnect</a>}</div></div></main>;

  const idx = PHASES.indexOf(room.phase);
  const left = room.phaseEndsAt ? room.phaseEndsAt - now : null;
  const joined = joinedSlots(room);
  const voting = room.voting || createVoting(room);
  const bots = joined.filter((s) => room.players[s]?.bot);

  const goTo = (phase: Phase) => {
    if (room.phase === 'sample' && phase === 'studio' && !everyoneSampleReady(room)) return;
    const mins = PHASE_MINUTES[phase];
    const patch: Patch = { phase, phaseEndsAt: mins ? Date.now() + mins * 60000 : null };
    if (phase === 'vote' && !room.voting) {
      if (eligibleSlots(room).length < 3) return;
      patch.voting = createVoting(room);
    }
    const voteRoom = patch.voting ? { ...room, voting: patch.voting as NonNullable<RoomState['voting']> } : room;
    // Demo seats act on their own at each step.
    if (phase === 'vote' || phase === 'reveal' || phase === 'flipback' || phase === 'teamup' || phase === 'done') {
      for (const b of bots) if (!Object.keys(room.players[b]?.votes || {}).length) {
        patch[`players.${b}.votes`] = botVotes(voteRoom, b);
        patch[`players.${b}.comments`] = botComments(voteRoom, b);
      }
    }
    let pairs = room.pairs;
    if ((phase === 'flipback' || phase === 'teamup') &&
        (!pairs || joined.some(s => !pairs?.[s]) || (phase === 'flipback' && !joined.some(s => room.players[s]?.flip)))) {
      pairs = automaticPairs(room); patch.pairs = pairs;
    }
    if ((phase === 'flipback' || phase === 'teamup') && pairs) {
      for (const b of bots) { const p = pairs[b]; if (p && room.players[b]?.flip?.of !== p) patch[`players.${b}.flip`] = botFlip(room, b, p); }
    }
    if (phase === 'teamup' || phase === 'done') for (const b of bots) if (room.players[b]?.teamUp == null) patch[`players.${b}.teamUp`] = true;
    store.update(patch);
  };

  const fillBots = () => {
    const patch: Patch = {};
    let remaining = demoSize - joined.length;
    for (const s of SLOTS) if (!room.players[s.id] && remaining > 0) { patch[`players.${s.id}`] = botPlayer(s.id, room); remaining--; }
    store.update(patch);
  };


  return (
    <Chassis
      left={<>
        <div className="brand">flip<span>this</span></div>
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <strong>Host</strong>
          <span className="hint truncate">{mode === 'online' ? 'Online lobby' : 'Local practice (this browser)'}</span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { clearSession(); router.push('/'); }}>Leave</button>
      </>}
      screen={<>
        <div className="screen-main">
          <div className="screen-title">{PHASE_LABELS[room.phase]}</div>
          <p className="phase-help">{joined.length}/{SLOTS.length} players · {PHASE_HELP[room.phase]}</p>
        </div>
        <div className="screen-side">
          <span className="screen-big">{formatClock(left)}</span>
          <span className="screen-label">{BPM} BPM · {KEY_LABEL} · {battleSample(room).label.toUpperCase()}</span>
        </div>
        <PhasePills phase={room.phase} />
      </>}
    >
      {error && <p className="error" role="alert">{error}</p>}
      <div className="split host-split">
        <div className="col">
          <section className="panel">
            <div className="panel-head">
              <h2>Run the battle</h2>
              <span className="hint">Timers are a guide. Nothing moves until you press Next.</span>
            </div>
            <div className="row">
              <button type="button" className="btn btn-sm" disabled={idx === 0} onClick={() => goTo(PHASES[idx - 1])}>Back</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={idx === PHASES.length - 1 || (room.phase === 'sample' && !everyoneSampleReady(room)) || (room.phase === 'studio' && !room.voting && eligibleSlots(room).length < 3)} onClick={() => goTo(PHASES[idx + 1])}>
                Next: {idx < PHASES.length - 1 ? PHASE_LABELS[PHASES[idx + 1]] : 'end'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => store.update({ phaseEndsAt: (room.phaseEndsAt && room.phaseEndsAt > Date.now() ? room.phaseEndsAt : Date.now()) + 60000 })}>+1 min</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => store.update({ phaseEndsAt: null })}>Clear timer</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}>New battle / reset</button>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><span className="hint">Demo room size</span>
                <input className="input input-sm" type="number" min={3} max={20} value={demoSize} onChange={e => setDemoSize(Math.max(3, Math.min(20, Number(e.target.value) || 3)))} style={{ width: 70 }} />
              </label>
              <button type="button" className="btn btn-ghost btn-sm" disabled={joined.length >= demoSize || !!room.voting} onClick={fillBots}>Fill to {demoSize} with demo players</button>
            </div>
            {room.phase === 'studio' && <p className="hint" style={{ margin: '10px 0 0' }}>{eligibleSlots(room).length}/{joined.length} eligible submissions. At least three are needed to vote. Starting voting locks the eligible beats and a balanced schedule of at most six matchups per person.</p>}
            {room.phase === 'lobby' && <p className="hint" style={{ margin: '10px 0 0' }}>The host panel runs the battle but has no studio. To play too, open the invite link in another tab and join with your name.</p>}
          </section>
          {(room.phase === 'lobby' || room.phase === 'taste') && <LobbyInvite room={room} transport={session.transport} />}
          {room.phase === 'sample' && <SampleBriefing room={room} />}
          {(room.phase === 'reveal' || idx > PHASES.indexOf('reveal')) && (
            <section className="panel fill">
              <div className="panel-head"><h2>Leaderboard</h2><span className="hint">100 pts per matchup win · click a submission for its comments · play beats here for the projector</span></div>
              <div className="scroll-y"><Leaderboard room={room} idPrefix="host" /></div>
            </section>
          )}
        </div>
        <div className="col">
          <section className="panel fill">
            <div className="panel-head"><h2>Players</h2><span className="hint">{room.lobby ? `Room ${room.lobby.code} · seats assigned automatically · 20 max` : 'Classic demo codes: PLAYER1–PLAYER20'}</span></div>
            <div className="scroll-y">
              <table className="status-grid">
                <thead><tr><th>Seat</th><th>Name</th><th>Taste</th><th>Ready</th><th>Beat</th><th>Votes</th><th>Flip Back</th><th>Team up</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {SLOTS.filter(s => room.players[s.id] || !room.lobby).map((s) => {
                    const p = room.players[s.id];
                    const beat = p?.beat ? normalizeBeat(p.beat) : null;
                    const nVotes = Object.keys(p?.votes || {}).length;
                    const needVotes = voting.schedule[s.id]?.length || 0;
                    return (
                      <tr key={s.id}>
                        <td><span className="row" style={{ gap: 6 }}><span className="dot" style={{ background: s.color }} /><code>{s.code}</code></span></td>
                        <td>{p ? <>{p.name}{p.bot && !p.name.includes('(demo)') && <span className="hint"> · demo</span>}</> : <span className="no">Empty</span>}</td>
                        <td>{p?.taste ? <>{p.taste.tags.join(', ')}</> : <span className="no">–</span>}</td>
                        <td>{p ? <span className={sampleReady(room, s.id) ? 'ok' : 'no'}>{sampleReady(room, s.id) ? 'Ready' : '–'}</span> : '–'}</td>
                        <td>{beat ? <span className={p?.submitted ? 'ok' : ''}>{p?.submitted ? 'Submitted' : 'Building'} · sample {sampleBars(beat)} bars</span> : <span className="no">–</span>}</td>
                        <td>{p ? `${nVotes}/${needVotes}` : '–'}</td>
                        <td>{p?.flip ? <span className={p.flip.done ? 'ok' : ''}>{p.flip.done ? 'Sent' : 'Editing'} · {p.flip.edits} edits</span> : <span className="no">–</span>}</td>
                        <td>{p?.teamUp == null ? <span className="no">–</span> : p.teamUp ? <span className="ok">Yes</span> : 'No'}</td>
                        <td>{p && <button type="button" className="btn btn-ghost btn-sm" onClick={() => store.removePlayer ? store.removePlayer(s.id) : store.update({ [`players.${s.id}`]: null })} aria-label={`Clear seat ${s.code}`}>Clear</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {room.lobby && !joined.length && <p className="hint">No players yet. Share the invite.</p>}
            </div>
          </section>
          <section className="panel fill">
            <div className="panel-head"><h2>Automatic taste matches</h2><span className="hint">Whole-room matching on vibe meaning plus song, artist and genre. Locks when Flip Back starts.</span></div>
            <div className="scroll-y">
              {joined.length < 2 ? <p className="hint">Waiting for at least two players.</p> : (
                <div className="card-list">
                  {Object.entries(matches).map(([a, b]) => (
                    <div key={a} className="card stack" style={{ gap: 4, padding: 10 }}>
                      <span><strong>{playerName(room, a as SlotId)}</strong> remixes <strong>{playerName(room, b)}</strong></span>
                      <span className="hint">{tasteFit(room, a as SlotId, b).reasons.join(' · ') || 'No close overlap — a chance to try something new.'}</span>
                    </div>
                  ))}
                </div>
              )}
              {joined.length >= 3 && joined.length % 2 === 1 && <p className="hint">One remix circle of three plus pairs: everyone gives and receives a flip. Each group forms a crew only if everyone in it agrees.</p>}
            </div>
          </section>
        </div>
      </div>
      <ChatDock key={room.battle?.id || 'legacy'} room={room} store={store} author="host" />

      {confirmReset && (
        <div className="dialog-back" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="dialog">
            <h2 id="reset-title">Start a new battle?</h2>
            <p className="hint" style={{ margin: 0 }}>This clears beats, votes, feedback and chat, rotates the shared sample, and reshuffles unique packs. In named lobbies, player identities and invite links are kept so everyone can play again.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
              <button type="button" className="btn btn-dark" onClick={() => { store.reset(); setConfirmReset(false); }}>New battle / reset</button>
            </div>
          </div>
        </div>
      )}
    </Chassis>
  );
}
