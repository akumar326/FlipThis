/**
 * Builds a small, public "sound profile" for an artist so Taste Drop matching
 * can tell when two different artists sound alike:
 *  - similar artists from Deezer's public related-artists API (no key)
 *  - genres and subgenres from MusicBrainz's curated genre list (no key)
 * Both are free. Failures return whatever was found; matching still works.
 */
export interface ArtistProfile { leadArtist: string; genres: string[]; similar: string[] }

const USER_AGENT = 'FlipThis/1.0 ( https://flipthis.vercel.app )';
const MAX_GENRES = 6;
const MAX_SIMILAR = 20;
const cache = new Map<string, { profile: ArtistProfile; expires: number }>();
let musicBrainzQueue: Promise<unknown> = Promise.resolve();

export const artistKey = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function json(url: string, headers: Record<string, string> = {}, retries = 0): Promise<any> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000), headers });
  // MusicBrainz answers 503 when it is rate limiting; one patient retry usually succeeds.
  if (response.status === 503 && retries > 0) {
    await new Promise(resolve => setTimeout(resolve, 1600));
    return json(url, headers, retries - 1);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
/** Genre-like community tags, used only if the curated genre lookup is unavailable. */
const GENRE_WORDS = /r&b|rnb|soul|pop|rock|hip hop|hip-hop|rap|house|techno|electr|jazz|punk|metal|indie|folk|country|trap|dance|emo|disco|funk|ambient|lo-fi|lofi|edm|garage|drill|grime|reggae|latin|k-pop|blues|classical|wave|grunge|gospel|afrobeat|dubstep|drum and bass|psychedelic|alternative|singer-songwriter/;

/** MusicBrainz asks for at most one request per second per client. */
function musicBrainz<T>(task: () => Promise<T>): Promise<T> {
  const run = musicBrainzQueue.then(task, task);
  musicBrainzQueue = run.then(() => new Promise(resolve => setTimeout(resolve, 1500)), () => new Promise(resolve => setTimeout(resolve, 1500)));
  return run;
}

async function deezerSimilar(name: string): Promise<string[]> {
  const search = await json(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`);
  const candidates: { id?: unknown; name?: unknown }[] = Array.isArray(search?.data) ? search.data : [];
  const match = candidates.find(a => typeof a.name === 'string' && artistKey(a.name) === artistKey(name));
  if (!match || typeof match.id !== 'number') return [];
  const related = await json(`https://api.deezer.com/artist/${match.id}/related?limit=${MAX_SIMILAR}`);
  return (Array.isArray(related?.data) ? related.data : [])
    .map((a: { name?: unknown }) => a.name).filter((n: unknown): n is string => typeof n === 'string' && !!n.trim())
    .map((n: string) => n.slice(0, 100)).slice(0, MAX_SIMILAR);
}

async function musicBrainzGenres(name: string): Promise<string[]> {
  const headers = { 'User-Agent': USER_AGENT, Accept: 'application/json' };
  const search = await musicBrainz(() => json(`https://musicbrainz.org/ws/2/artist/?query=${encodeURIComponent(`artist:"${name.replace(/"/g, '')}"`)}&limit=5&fmt=json`, headers, 1));
  const artists: { id?: unknown; name?: unknown; score?: unknown; tags?: { name?: unknown; count?: unknown }[] }[] = Array.isArray(search?.artists) ? search.artists : [];
  const match = artists.find(a => typeof a.name === 'string' && artistKey(a.name) === artistKey(name) && Number(a.score) >= 90);
  if (!match || typeof match.id !== 'string' || !/^[0-9a-f-]{36}$/.test(match.id)) return [];
  const ranked = (list: unknown) => (Array.isArray(list) ? list : [])
    .filter((g: { name?: unknown; count?: unknown }) => typeof g.name === 'string' && Number(g.count) > 0)
    .sort((a: { count: number }, b: { count: number }) => b.count - a.count)
    .map((g: { name: string }) => g.name.toLowerCase().slice(0, 60));
  try {
    const detail = await musicBrainz(() => json(`https://musicbrainz.org/ws/2/artist/${match.id}?inc=genres&fmt=json`, headers, 1));
    const genres = ranked(detail?.genres);
    if (genres.length) return genres.slice(0, MAX_GENRES);
  } catch { /* fall back to search tags */ }
  return ranked(match.tags).filter((tag: string) => GENRE_WORDS.test(tag)).slice(0, MAX_GENRES);
}

export async function artistProfile(name: string): Promise<ArtistProfile> {
  const leadArtist = name.trim().slice(0, 200);
  const key = artistKey(leadArtist);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.profile;
  const [similar, genres] = await Promise.allSettled([deezerSimilar(leadArtist), musicBrainzGenres(leadArtist)]);
  const profile: ArtistProfile = {
    leadArtist,
    similar: similar.status === 'fulfilled' ? similar.value.filter(n => artistKey(n) !== key) : [],
    genres: genres.status === 'fulfilled' ? genres.value : [],
  };
  // Cache complete answers for 12 hours; partial ones (e.g. a MusicBrainz rate limit) only briefly, so they are retried.
  if (profile.similar.length && profile.genres.length) cache.set(key, { profile, expires: Date.now() + 12 * 3600_000 });
  else if (profile.similar.length || profile.genres.length) cache.set(key, { profile, expires: Date.now() + 60_000 });
  return profile;
}
