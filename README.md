# FlipThis

A 3–20-player beat battle prototype for COGS 123. Everyone flips the same original vocal chop with a unique compatible sound pack, votes blind, then remixes another player's beat (Flip Back) and decides whether to form a crew.

**Stack:** Next.js 15 (App Router, TypeScript) · Tone.js for audio · server-authorized Firestore lobbies online · browser storage for local practice. Deployment preparation: [DEPLOYMENT.md](DEPLOYMENT.md).

## How a session runs

Choose **Create a lobby**, enter a lobby name and your name, and share the six-character room code or invite link. Classmates choose **Join a lobby**, enter their names, and receive free seats automatically (up to twenty). Your browser saves private host/player access so refreshes and returning visits keep your spot and work. Only the host can control phases, reset the battle, fill demo seats, or remove players.

Without online credentials, the same lobby flow runs as local practice between tabs in this browser. The **Classic single-device demo** section preserves HOST and PLAYER1–PLAYER20 seat codes. For online account setup and deployment, follow [DEPLOYMENT.md](DEPLOYMENT.md).

There are **20 distinct complementary packs**: the original Cloud, Keys, Strings, and Synth banks plus 16 synthesized packs. Every pack contains chords, melody, bass, and FX. All fit the shared 130 BPM / B minor progression. Each new battle shuffles the packs across all twenty seats without replacement, so personal loop files are never shared between players in that battle. Returning seats also receive a different pack from the preceding battle. Assignment is saved in the room; refreshing or rejoining keeps the same pack and beat. Legacy seat codes remain aliases; existing battles retain their original sounds until you start a new battle.

All players share one battle sample with original, reversed, and lo-fi versions and can pick any of 8 drum kits: Boom-bap, Trap, Lo-fi, House, Techno, Breakbeat, Garage, and Synthwave. The four new kits contain original synthesized kick, snare, hat, and clap WAVs; regenerate them with `npm run generate-drums`. Each kit has a preset rhythm available via **Kit groove**.

Taste Drop: players search for their favorite song, and the search hits Spotify's official Web API. Selecting a result saves that exact Spotify track, so every song on the taste wall is a Spotify embed, never plain text. The server rejects tastes without a Spotify pick. Players always type their own two vibe tags; nothing is auto-filled from the song. The selection and the wall sit side by side. Search needs `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` (see [DEPLOYMENT.md](DEPLOYMENT.md)).

Matching compares the vibe tags (exact wording and related meanings such as dreamy/ethereal or chill/relaxed) and the artists' sound. When a player selects a song, the server builds a free, keyless profile of its lead artist: similar artists from Deezer's public related-artists API and genres/subgenres from MusicBrainz. Two different artists still match when one lists the other as similar, when both sit near the same artists, or when they share a subgenre (e.g. alternative r&b) or genre family. Same artist (including featured credits) and the same song count too. Vibes contribute up to 60 points and artist/genre evidence up to 40. Host and Flip Back cards show the reasons (“Similar artists: Frank Ocean and Childish Gambino”, “Same subgenre: neo soul”). If a provider is slow or down, the song saves without that part of the profile and vibes still match. This is a transparent similarity heuristic, not audio analysis or an external AI model.

The matcher optimizes fit across the whole room rather than pairing adjacent seats. Odd-sized rooms jointly choose one trio and all remaining pairs, so a strong trio cannot be chosen at the expense of the rest of the room. The objective sums each participant’s partner fit (each trio uses the average fit to its other members). Ties use a stable battle-specific shuffle, so reconnects preserve choices without relying on seat order. Host and Flip Back cards show the actual reasons. Matches lock when Flip Back starts; everyone gives and receives a flip, and a trio forms a crew only if all three agree.

Every phase except beat making fits on one laptop screen (tested at 1280×800 and 1440×900): a compact top bar shows the phase, instructions, timer and progress, and each phase lays out its widgets side by side. Flip and Flip Back keep the full-size studio and scroll normally so nothing is squeezed or cut off. Long lists, such as the taste wall or the leaderboard, scroll inside their own panel. Phones and short windows fall back to normal page scrolling.

Phases (the host presses **Next** to move everyone): Lobby → Taste Drop → Battle Sample → Flip → Vote → Reveal → Flip Back → Team Up → Crews.

On **Battle Sample**, participants hear only the shared sample and ready up. The host sees readiness live and starts Flip once all players are ready (at least three). Demo players are ready automatically. The host’s room code is enlarged for projection.

The arrangement is **16 bars**, with independently editable loop placements and drum toggles in every bar. Drums start as one pattern that repeats wherever drums are on, exactly as before. **+ New pattern** copies the current pattern as a variation (up to 8, lettered A–H). Once there is more than one, pattern pills appear on the Drums row: pick a pattern to edit it in the sequencer, then click or paint Drums bars to place it, or drag a pattern letter onto a bar. Deleting a pattern sends its bars back to A. Scroll horizontally to reach all bars on smaller screens. Every source loop is **8 bars at 130 BPM in B minor** and follows the same progression (Bm · Bm · F#m7 · A · Bm · Bm · F# · A), so any loop from any bank fits with any other. Arrangement bars 1–8 use source bars 1–8; bars 9–16 use source bars 1–8 again. The drum sequencer supports 8 or 16 steps per bar, repeated in each enabled bar. Expanding preserves hits on their existing timing; reducing removes the finer in-between hits. Each lane has sticky sound pills with compact loop codes and mini waveforms. Tap a pill to hear/select it; every row defaults to its first sound. Click an empty bar to add, click a filled bar to remove, or drag across one row to paint/erase. Pills can also be dragged onto a bar. Keyboard Enter toggles focused cells. Flip Back includes the partner’s used sounds alongside your own, and submitting locks all grid/drum edits.

For rehearsals, choose a **Demo room size** between 3 and 20 (default 4), then fill to that size. Demo seats submit a beat, vote, leave clearly labeled demo feedback, flip, and say yes to teaming up automatically. All 20 demo seats have distinct emotional vibe tags; their song previews use a small catalog of four different artists.

## Fresh sounds for each battle

Use **New battle / reset** in the host panel to clear the finished round and reshuffle each participant’s unique complementary pack. Every new battle uses the original Vocal Chop, with its reverse and lo-fi variants. Reloading resumes the saved battle. Older saved battles retain their sample until reset.

The new library contains 85 original synthesized eight-bar WAV files: 64 personal loops and 21 shared sample variants. Regenerate these and their waveform previews with `npm run generate-loops`. Generation is offline and deterministic; all generated loops use 22.05 kHz mono PCM, the project tempo, and the existing chord progression. Reverse variants reverse within each bar to keep harmonic changes aligned. The original source loops are retained. Only the current battle’s sample variants and a player’s own pack are loaded for editing; imported partner sounds also load during remixing.

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # packs, matching, drum patterns, voting letters/points, Spotify search, API, local sync
npm run typecheck
npm run test:studio-browser # local browser rehearsal; dev server + public provider access needed
```

Without the three server-only Firebase credentials, named lobbies run in **local practice mode**. Open the host invite in additional tabs in the same browser. Existing classic demo rooms remain unchanged.

## Go online without enabling billing

Use a Firebase **Spark** project and a personal Vercel **Hobby** account. Online mutations go through the Next.js API; browser Firestore access is denied. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for account creation, private credential setup, real Firebase verification, Git-based deployment and a cross-device rehearsal. No online deployment has been configured by the code itself.

## Swapping in your own loops

All loop files live in `public/audio/loops/` and are listed in `lib/config.ts`. To use your own:

1. Put the originals in `loops-src/` and describe them in `loops-src/manifest.json` (`file`, target `id`, source `bpm`, `semitones` to shift into B minor).
2. `npm run prepare-loops` (needs ffmpeg with the rubberband filter). This time-stretches and pitch-shifts each file to exactly 8 bars at 130 BPM.
3. If you add or rename loops, update `BANKS` / `BATTLE_SAMPLES` in `lib/config.ts` (generated pack metadata is in `lib/soundCatalog.json`).

Credits: the Greentea pad and the vocal chop are Looperman loops (converted to 130 BPM / B minor). All other loops and drum sounds were synthesized for this project.

## Tweaks

- Phase lengths and minimum sample bars: `lib/config.ts`
- Seat codes and capacity: `SLOTS` in `lib/config.ts`
- Look and feel: `app/globals.css`

Flip Back allows unlimited edits until the player presses Done (and can be reopened with Keep editing). Voting shows a green confirmation with a brief shake and waits at least 750 ms, plus successful saving, before advancing. Reduced-motion preferences disable the shake.

## Voting and feedback

Voting freezes submitted beats that meet the shared-sample requirement. At least three eligible submissions are needed. Players who miss this cutoff observe voting and can still join the remix. Only eligible submitters judge this round; late joins do not change the schedule.

| Eligible submissions | Matchups per person | Scheduled judgments per beat |
|---|---:|---:|
| 3 | 1 | 2 |
| 4 | 3 | 6 |
| 5–20 | 6 | 12 |

Every eligible submission gets one letter (A–T) for the whole vote, shuffled per battle so letters don't reveal seats; matchups read “Beat K vs Beat F”. Each cyclic round gives every beat one left and one right appearance, excludes self-voting, and avoids repeat matchups for a voter. Offset selection spreads opponents and listeners. At 20 submissions, each beat faces twelve different opponents. Each matchup win is worth 100 points. Results show a game-show podium for the top three: a purple stage where blocks rise 3rd, 2nd, then 1st (center, tallest), with medal badges showing the real rank (ties share it). Everyone else follows in a compact ranked list. This is a short-session sample of preferences, not an exhaustive tournament. The host leaderboard stays hidden during blind voting.

Voters can write an optional, kind, specific note under either beat (280 characters). Notes save alongside the A/B choice, including feedback for the beat that was not selected. Reviewing a beat again lets a voter update their single note to that creator. On the Results screen, clicking a submission (or its “💬 comments” link) shows its reviewers' names and comments underneath (below the podium for the top three). Comments aren't shown during Flip Back. As with the existing prototype, blind identities and feedback visibility are enforced by the interface; room snapshots are readable only by authenticated room members; blind comparison labels are still a presentation convention.

## Room chat

The chat is a frosted, translucent popup in the bottom-right corner, with an unread badge. Each new phase starts with it minimized. Room chat is available to players and the facilitator in the Lobby and from Reveal through Crews. It pauses during Taste Drop, creation, and blind voting. The same conversation resumes after voting, with author names, phase labels, Enter-to-send, and Shift+Enter for line breaks. Reading older messages does not force a jump to the latest message.

Messages persist across refreshes in the current room, and **New battle / reset** clears them. Each message is limited to 400 characters; the latest 150 are kept. Demo bots have randomized, saved personalities (cheerful, curious, dreamy, groove-loving, thoughtful, or playful). They leave varied feedback based on the submitted arrangement and occasionally post clearly labeled, friendly global messages while the host panel is open. A shared room schedule limits them to three messages per open-chat phase, with an initial delay and roughly 25–45 seconds between messages. They stay silent during Taste Drop, Battle Sample, beat building, and blind voting. Only the host can advance the demo schedule, and duplicate host tabs cannot duplicate messages. Local writes use Web Locks in supporting browsers to serialize chat and beat updates; online Firestore mutations use server transactions. Sends check the latest phase and battle ID so a delayed message cannot leak into a later battle. Local mode still shares chat only among tabs in the same browser/origin. Online role and phase permissions are enforced by the server; private access-token digests never enter room snapshots. Classic demo mode remains a trusted single-device rehearsal.

## Verification

`npm test` covers existing game/audio behavior plus the real HTTP lobby handlers using an isolated repository. `npm run test:browser` exercises fresh browser profiles; `npm run test:firebase` is an explicit credentialed cloud check. See [DEPLOYMENT.md](DEPLOYMENT.md) for what each verifies.

After reveal, everyone can listen to each submission and open its voting comments, including who wrote them. Mutually formed pairs and trios get a private **Your crew** tab in the chat popup during Team Up and on the final Crews screen. Named-lobby responses include only the current player’s crew messages; the host and other crews do not receive them. Crew and global chat histories clear with a new battle. Global chat has no suggested-message buttons or empty-state conversation box.

The studio transport has Play/Stop, a separate Pause/Resume control, Stop-to-start, and **⟲ From bar 1**. **Space** plays/stops from outside text inputs, selects, and editable content; holding it does not retrigger, and a focused grid cell/button does not also click. Phase instructions follow the actual nine-step flow, including Battle Sample. The Lobby has six brief overview cards; the host panel explains how to join separately as a player.

`npm test` additionally covers Spotify search (mocked), Spotify-only taste saves, drum patterns, voting letters and points. `npm run test:studio-browser` rehearses local practice with mocked Spotify search and real embeds: search-and-select, manual vibes, one-screen layout, grid painting, drum patterns, lettered voting, the podium and comments, the chat popup, and Flip Back. No Firebase documents are created by that rehearsal.
