import type { Phase } from '@/lib/config';

const instructions: Record<Phase, string> = {
  lobby: 'Wait for everyone; read how the battle works and listen to your sounds.',
  taste: 'Search for your favorite song, select it on Spotify, write two vibe tags, and drop it on the wall.',
  sample: 'Listen to the shared battle sample, then ready up. The host starts Flip when everyone is ready.',
  studio: 'Click grid boxes to place sounds, build drum patterns, press Space to listen, then Submit.',
  vote: 'Each beat has a letter. Listen to both, pick one, and optionally leave a kind, specific note.',
  reveal: 'See the podium. Click any submission to read the comments on it.',
  flipback: 'Remix your matched partner’s beat; press Done when ready.',
  teamup: 'Hear the remix of your beat and decide whether to form a crew.',
  done: 'Meet the crews, chat with your collaborators in the chat bubble, and share your feedback.',
};
export function PhaseInstructions({ phase }: { phase: Phase }) {
  return <p className="phase-help" aria-label="What to do now">{instructions[phase]}</p>;
}
export function BattleInstructions() {
  const cards = [
    ['Taste Drop', 'Pick a favorite song on Spotify and write two vibe tags.'],
    ['Flip', 'Use the shared sample, your sounds, and drums to finish a beat.'],
    ['Vote', 'Listen blind, choose a beat, and leave a kind, specific note.'],
    ['Reveal', 'See the podium and read the feedback on each beat.'],
    ['Flip Back', 'Remix a matched collaborator’s beat with unlimited edits.'],
    ['Team Up', 'Listen to the remixes and mutually choose whether to form a crew.'],
  ];
  return <section className="panel"><h2 style={{ fontSize: 15, marginBottom: 10 }}>How a battle works</h2><ol className="battle-howto">{cards.map(([title, text]) => <li className="card stack" key={title}><strong>{title}</strong><span className="hint">{text}</span></li>)}</ol><p className="hint" style={{ margin: '8px 0 0' }}>The host moves everyone to the next step.</p></section>;
}
