import { NextRequest, NextResponse } from 'next/server';
import { allowedSongMedia, songEmbed, type SongPreview } from '@/lib/songs';

/**
 * Song search for Taste Drop, backed by the official Spotify Web API
 * (Client Credentials). Every result is a real Spotify track, so the taste
 * wall can always embed the pick. Credentials stay server-only.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RESULT_LIMIT = 6; // Spotify Development Mode allows at most 10 per search.
let cachedToken: { value: string; expires: number } | null = null;

function spotifySearchReady(): boolean {
  return !!(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 30_000) return cachedToken.value;
  const credentials = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(6500),
    headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== 'string') throw new Error('Spotify sign-in failed');
  cachedToken = { value: data.access_token, expires: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return cachedToken.value;
}

interface SpotifyTrack {
  id?: unknown; name?: unknown;
  artists?: { id?: unknown; name?: unknown }[];
  album?: { images?: { url?: unknown; width?: unknown }[] };
}

function toPreview(track: SpotifyTrack): SongPreview | null {
  if (typeof track.id !== 'string' || !/^[A-Za-z0-9]{22}$/.test(track.id) || typeof track.name !== 'string') return null;
  const artist = (track.artists || []).map(a => a?.name).filter((n): n is string => typeof n === 'string').join(', ').slice(0, 200);
  const images = (track.album?.images || []).filter(image => typeof image?.url === 'string');
  // Prefer the ~300px cover; Spotify lists images largest first.
  const art = (images.find(image => Number(image.width) <= 320 && Number(image.width) >= 200) || images[images.length - 1])?.url;
  const trackTitle = track.name.slice(0, 200);
  const preview: SongPreview = {
    provider: 'spotify', title: (artist ? `${artist} – ${trackTitle}` : trackTitle).slice(0, 100),
    url: `https://open.spotify.com/track/${track.id}`, trackTitle,
    ...(artist ? { artist } : {}),
    ...(allowedSongMedia(art, 'art') ? { art: art as string } : {}),
  };
  return songEmbed(preview) ? preview : null;
}

/** Artist genres improve taste matching; failures leave results usable. */
async function addGenres(token: string, tracks: SpotifyTrack[], results: SongPreview[]) {
  const ids = [...new Set(tracks.map(t => t.artists?.[0]?.id).filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id)))];
  const genres = new Map<string, string>();
  await Promise.all(ids.map(async id => {
    try {
      const response = await fetch(`https://api.spotify.com/v1/artists/${id}`, { cache: 'no-store', signal: AbortSignal.timeout(4000), headers: { Authorization: `Bearer ${token}` } });
      const data = response.ok ? await response.json() : null;
      if (Array.isArray(data?.genres) && typeof data.genres[0] === 'string') genres.set(id, data.genres.slice(0, 2).join(', ').slice(0, 100));
    } catch { /* optional metadata */ }
  }));
  tracks.forEach((track, i) => {
    const genre = genres.get(track.artists?.[0]?.id as string);
    if (genre && results[i]) results[i].genre = genre;
  });
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q')?.trim() || '';
  if (query.length < 2 || query.length > 100) return NextResponse.json({ results: [], error: 'Type at least 2 characters of a song or artist.' }, { status: 400 });
  if (!spotifySearchReady()) return NextResponse.json({ results: [], error: 'Spotify search isn’t set up on this server yet. Ask the host to add the Spotify keys.' }, { status: 503 });
  try {
    const token = await accessToken();
    const url = new URL('https://api.spotify.com/v1/search');
    url.search = new URLSearchParams({ q: query, type: 'track', limit: String(RESULT_LIMIT), market: 'US' }).toString();
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) cachedToken = null;
    if (!response.ok) throw new Error('Spotify search unavailable');
    const data = await response.json();
    const tracks: SpotifyTrack[] = [];
    const results: SongPreview[] = [];
    for (const track of Array.isArray(data?.tracks?.items) ? data.tracks.items : []) {
      const preview = toPreview(track);
      if (preview) { tracks.push(track); results.push(preview); }
    }
    await addGenres(token, tracks, results);
    return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ results: [], error: 'Spotify search is unavailable right now. Please try again in a moment.' }, { status: 503 });
  }
}
