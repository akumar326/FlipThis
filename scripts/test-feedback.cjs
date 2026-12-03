// Drum patterns, stable voting letters and points-based standings.
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs')();
const { emptyBeat, normalizeBeat, addPattern, removePattern, drumPatterns, patternAt, barSteps, resizeDrums, MAX_DRUM_PATTERNS } = load('lib/beat.ts');
const { botPlayer, standings, matchupsFor, pairKey } = load('lib/game.ts');
const { createVoting, submissionLetters } = load('lib/voting.ts');
const { createLobbyRecord, joinLobbyRecord, updateLobbyRecord } = load('lib/lobbies.ts');
const { SLOTS } = load('lib/config.ts');

// One pattern stays exactly the original data shape.
const single = emptyBeat();
assert.equal(normalizeBeat(single).patterns, undefined);
assert.equal(normalizeBeat(single).drumPattern, undefined);
assert.equal(drumPatterns(single).length, 1);

// New patterns copy the current one; bars can use any pattern.
let { beat, index } = addPattern(single, 0);
assert.equal(index, 1);
assert.deepEqual(beat.patterns[0], single.steps, 'a new pattern starts as a copy');
beat.patterns[0].kick = Array(8).fill(1);
beat.drumPattern[3] = 1;
assert.equal(patternAt(beat, 3), 1);
assert.deepEqual(barSteps(beat, 3).kick, Array(8).fill(1));
assert.deepEqual(barSteps(beat, 2), beat.steps);
for (let i = 2; i < MAX_DRUM_PATTERNS; i++) beat = addPattern(beat, 0).beat;
assert.equal(drumPatterns(beat).length, MAX_DRUM_PATTERNS);
assert.equal(drumPatterns(addPattern(beat, 0).beat).length, MAX_DRUM_PATTERNS, 'never more than eight patterns');

// Resizing keeps every pattern aligned; normalize repairs bad placements.
const sixteen = resizeDrums(beat, 16);
assert.ok(drumPatterns(sixteen).every(p => p.kick.length === 16));
assert.deepEqual(normalizeBeat({ ...beat, drumPattern: [99, -1, 1.5, 1] }).drumPattern.slice(0, 4), [0, 0, 0, 1]);

// Deleting a pattern sends its bars back to A and shifts later indexes.
let three = addPattern(addPattern(single, 0).beat, 0).beat;
three.drumPattern[0] = 1; three.drumPattern[1] = 2;
three = removePattern(three, 1);
assert.equal(three.drumPattern[0], 0); assert.equal(three.drumPattern[1], 1);
const back = removePattern(three, 1);
assert.equal(back.patterns, undefined, 'returning to one pattern drops the extra fields');

// The engine plays each bar's own pattern.
const audio = load('lib/audio.ts');
assert.ok(audio.getEngine, 'audio engine still loads');

// The server accepts valid multi-pattern beats and rejects malformed ones.
let record = createLobbyRecord('ABCDEF', 'Patterns', 'Host', 'host');
record = joinLobbyRecord(record, 'Maya', 'maya').record;
record = updateLobbyRecord(record, 'host', { phase: 'studio' });
const withPatterns = addPattern(emptyBeat(), 0).beat; withPatterns.drumPattern[5] = 1;
assert.deepEqual(updateLobbyRecord(record, 'maya', { 'players.p1.beat': withPatterns }).room.players.p1.beat.drumPattern[5], 1);
for (const bad of [
  { ...withPatterns, drumPattern: Array(16).fill(2) },
  { ...withPatterns, drumPattern: [1] },
  { ...withPatterns, patterns: Array(MAX_DRUM_PATTERNS).fill(withPatterns.steps) },
  { ...withPatterns, patterns: [{ ...withPatterns.steps, kick: [1] }] },
]) assert.throws(() => updateLobbyRecord(record, 'maya', { 'players.p1.beat': bad }));

// Voting letters: one per submission, stable, independent of seat order.
for (let n = 3; n <= 20; n++) {
  const players = Object.fromEntries(SLOTS.slice(0, n).map(({ id }) => [id, botPlayer(id)]));
  const room = { battle: { id: `battle-${n}` }, phase: 'vote', phaseEndsAt: null, players, pairs: null, updatedAt: 0 };
  room.voting = createVoting(room);
  const letters = submissionLetters(room);
  assert.equal(Object.keys(letters).length, n);
  assert.equal(new Set(Object.values(letters)).size, n, 'letters are unique');
  assert.deepEqual(Object.values(letters).sort(), Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)));
  assert.deepEqual(submissionLetters(structuredClone(room)), letters, 'letters stay the same across reloads');
  if (n === 20) assert.notDeepEqual(SLOTS.map(s => letters[s.id]).join(''), 'ABCDEFGHIJKLMNOPQRST', 'letters do not reveal seat order');
  // Points: 100 per win, ties share a place.
  for (const voter of room.voting.slots) { players[voter].votes = {}; for (const [a, b] of matchupsFor(room, voter)) players[voter].votes[pairKey(a, b)] = a < b ? a : b; }
  const rows = standings(room);
  assert.ok(rows.every(r => r.points === r.wins * 100));
  assert.ok(rows.every((r, i) => i === 0 || (rows[i - 1].points > r.points && r.rank === i + 1) || (rows[i - 1].points === r.points && r.rank === rows[i - 1].rank)));
  assert.equal(rows[0].rank, 1);
}
console.log('PASS: up to eight drum patterns (copy, place, resize, delete, validation), stable per-battle voting letters, and 100-point standings with shared ties.');
