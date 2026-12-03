'use client';
import { useEffect, useRef, useState } from 'react';
import { allowedSongMedia, songEmbed, type SongPreview as Preview } from '@/lib/songs';
import { TasteAudio, stopTasteAudio } from './TasteAudio';
import { stopAll } from './Playback';

/** Compact Spotify player. Older saved tastes from other providers still get a player. */
export function SongEmbed({ preview }: { preview?: Preview }) {
  const embed = preview && songEmbed(preview);
  if (!preview || !embed) return null;
  if (preview.provider !== 'spotify') return <SongPreview preview={preview} />;
  return <iframe className="spotify-embed" title={`Spotify: ${preview.title}`} src={`${embed}?utm_source=generator`} height={80} loading="lazy"
    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />;
}

// A single open provider player avoids several legacy taste-wall songs playing at once.
export function SongPreview({ preview }: { preview?: Preview }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('flipthis:close-song-previews', close);
    return () => window.removeEventListener('flipthis:close-song-previews', close);
  }, []);
  const embed = preview && songEmbed(preview);
  if (!preview || !embed) return null;
  return <div className="stack song-preview">
    {allowedSongMedia(preview.audio, 'audio') && <TasteAudio preview={preview} />}
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
      stopTasteAudio();
      stopAll();
      window.dispatchEvent(new Event('flipthis:close-song-previews'));
      setOpen(!open);
    }} aria-expanded={open}>
      {open ? 'Close preview' : 'Listen to song'}
    </button>
    {open && <iframe title={`Song preview: ${preview.title}`} src={embed} height={preview.provider === 'youtube' ? 210 : 175}
      style={{ width: '100%', border: 0, borderRadius: 12 }} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
  </div>;
}

/** Search Spotify and pick an exact track; the pick is always a Spotify embed. */
export function SongSearch({ picked, onPick }: { picked?: Preview; onPick: (preview: Preview | undefined) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Preview[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);

  async function search(value: string) {
    const term = value.trim();
    controller.current?.abort();
    const run = ++sequence.current;
    if (term.length < 2) { setResults([]); setLoading(false); setMessage(''); return; }
    controller.current = new AbortController();
    setLoading(true); setMessage('');
    try {
      const response = await fetch(`/api/song-search?q=${encodeURIComponent(term)}`, { signal: controller.current.signal, cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (run !== sequence.current) return;
      if (!response.ok) throw new Error(data.error || 'Spotify search is unavailable right now.');
      setResults(data.results || []);
      if (!data.results?.length) setMessage('No songs found on Spotify. Try the artist name plus the title.');
    } catch (err) {
      if (run === sequence.current && !(err instanceof Error && err.name === 'AbortError')) { setResults([]); setMessage(err instanceof Error ? err.message : 'Spotify search is unavailable right now.'); }
    } finally { if (run === sequence.current) setLoading(false); }
  }
  useEffect(() => {
    const timer = setTimeout(() => void search(query), 400);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => () => { sequence.current++; controller.current?.abort(); }, []);

  if (picked) return <div className="stack song-picked">
    <SongEmbed preview={picked} />
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <span className="hint">Selected on Spotify{picked.genre ? ` · ${picked.genre}` : ''}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onPick(undefined); setResults([]); setQuery(''); }}>Change song</button>
    </div>
  </div>;

  return <div className="stack song-search">
    <div className="field">
      <label htmlFor="song-search">Search for your favorite song</label>
      <input id="song-search" className="input" value={query} maxLength={100} autoComplete="off" placeholder="Song title or artist"
        onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void search(query); } }} />
    </div>
    <div aria-live="polite" className="hint">{loading ? 'Searching Spotify…' : message}</div>
    {!!results.length && <ul className="song-results" aria-label="Spotify results">
      {results.map(result => <li key={result.url}>
        <button type="button" className="song-result" onClick={() => onPick(result)} aria-label={`Select ${result.title}`}>
          {allowedSongMedia(result.art, 'art') ? <img src={result.art} alt="" /> : <span className="song-result-art" aria-hidden="true" />}
          <span className="grow stack" style={{ gap: 2 }}><strong>{result.trackTitle || result.title}</strong><span className="hint">{result.artist}</span></span>
          <span className="chip-mono">Select</span>
        </button>
      </li>)}
    </ul>}
  </div>;
}
