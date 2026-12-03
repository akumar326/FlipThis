import type { SlotId } from './config';
import type { PlayerState, Taste } from './types';

const DEMO_TASTE_VERSION = 5;
// Curated Spotify tracks avoid network lookup failures while filling demo seats.
const DEMO_TASTES: Record<'p1' | 'p2' | 'p3' | 'p4', Taste> = {
  p1: {
    song: 'Frank Ocean – White Ferrari', tags: ['quiet longing', 'bittersweet memories'],
    preview: { provider: 'spotify', title: 'Frank Ocean – White Ferrari', url: 'https://open.spotify.com/track/2LMkwUfqC6S6s6qDVlEuzV', artist: 'Frank Ocean', trackTitle: 'White Ferrari' },
  },
  p2: {
    song: 'Daft Punk – One More Time', tags: ['shared euphoria', 'endless possibility'],
    preview: { provider: 'spotify', title: 'Daft Punk – One More Time', url: 'https://open.spotify.com/track/0DiWol3AO6WpXZgp0goxAV', artist: 'Daft Punk', trackTitle: 'One More Time' },
  },
  p3: {
    song: 'Childish Gambino – Redbone', tags: ['inner peace', 'gentle optimism'],
    preview: { provider: 'spotify', title: 'Childish Gambino – Redbone', url: 'https://open.spotify.com/track/3kxfsdsCpFgN412fpnW85Y', artist: 'Childish Gambino', trackTitle: 'Redbone' },
  },
  p4: {
    song: 'Paramore – Hard Times', tags: ['restless energy', 'defiant joy'],
    preview: { provider: 'spotify', title: 'Paramore – Hard Times', url: 'https://open.spotify.com/track/0w5Bdu51Ka25Pf3hojsKHh', artist: 'Paramore', trackTitle: 'Hard Times' },
  },
};

export function demoTaste(slot: SlotId): Taste {
  const index = Number(slot.slice(1)) - 1;
  const taste = DEMO_TASTES[`p${index % 4 + 1}` as keyof typeof DEMO_TASTES];
  const extraTags = [
    ['tender hope', 'distant wonder'], ['wild freedom', 'fearless love'],
    ['silent awe', 'open horizons'], ['sweet melancholy', 'fragile trust'],
    ['cosmic solitude', 'weightless dreams'], ['radiant gratitude', 'playful mischief'],
    ['secret yearning', 'soft courage'], ['electric anticipation', 'reckless abandon'],
    ['restful belonging', 'patient healing'], ['wistful nostalgia', 'fading summer'],
    ['unspoken affection', 'deep reflection'], ['fierce resolve', 'beautiful chaos'],
    ['peaceful surrender', 'timeless wonder'], ['aching distance', 'new beginnings'],
    ['unbridled delight', 'curious uncertainty'], ['dreamlike escape', 'steadfast devotion'],
  ];
  if (index >= 4) return { ...taste, tags: [...extraTags[index - 4]], preview: { ...taste.preview! } };
  return { ...taste, tags: [...taste.tags], preview: { ...taste.preview! } };
}

/** Upgrade only demo Taste Drops, leaving the rest of a saved session intact. */
export function upgradeDemoTaste(player: PlayerState, slot: SlotId): PlayerState {
  if (!player.bot || (player.demoTasteVersion || 0) >= DEMO_TASTE_VERSION) return player;
  return { ...player, taste: demoTaste(slot), demoTasteVersion: DEMO_TASTE_VERSION };
}
