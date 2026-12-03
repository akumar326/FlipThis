const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs')();
const { spotifyTrackId, songEmbed, allowedSongMedia } = load('lib/songs.ts');
const { GET } = load('app/api/song-search/route.ts');
const { createLobbyRecord, joinLobbyRecord, updateLobbyRecord } = load('lib/lobbies.ts');
const id = '3U4isOIWM3VvDubwSI3y7a', url = `https://open.spotify.com/track/${id}`;
const art = 'https://i.scdn.co/image/cover300';
for (const valid of [url, `${url}?si=example`, url.replace('/track/', '/intl-en/track/'), `spotify:track:${id}`]) assert.equal(spotifyTrackId(valid), id);
for (const invalid of [url.replace('https:', 'http:'), url.replace('open.spotify.com', 'open.spotify.com.evil.test'), url.replace('/track/', '/playlist/'), url.replace('/track/', '/album/'), `${url}/extra`, url.replace(id, 'short'), 'spotify:album:' + id, url.replace('open.spotify.com', 'user@open.spotify.com'), url.replace('open.spotify.com', 'open.spotify.com:444'), 'javascript:alert(1)']) assert.equal(spotifyTrackId(invalid), null);
assert.equal(songEmbed({ provider: 'spotify', title: 'Song', url }), `https://open.spotify.com/embed/track/${id}`);
assert.equal(songEmbed({ provider: 'spotify', title: 'Bad', url: url.replace('/track/', '/playlist/') }), null);
for (const host of ['audio-ssl.itunes.apple.com', 'a.mzstatic.com', 'p.scdn.co']) assert.equal(allowedSongMedia(`https://${host}/clip`, 'audio'), true);
for (const host of ['i.scdn.co', 'cdn.spotifycdn.com', 'a.mzstatic.com', 'a.itunes.apple.com']) assert.equal(allowedSongMedia(`https://${host}/cover`, 'art'), true);
for (const value of ['http://p.scdn.co/a', 'https://p.scdn.co.evil.test/a', 'https://evil.test/a', 'https://user:pass@p.scdn.co/a', 'https://p.scdn.co:444/a', 'data:audio/wav;base64,AAAA', 'https://audio-ssl.itunes.apple.com/' + 'a'.repeat(2000), 42]) assert.equal(allowedSongMedia(value, 'audio'), false);

const request = q => ({ nextUrl: new URL(`http://localhost/api/song-search?q=${encodeURIComponent(q)}`) });
const track = (trackId, name, artist, artistId = 'A'.repeat(22)) => ({ id: trackId, name, artists: [{ id: artistId, name: artist }], album: { images: [{ url: 'https://i.scdn.co/image/cover640', width: 640 }, { url: art, width: 300 }, { url: 'https://i.scdn.co/image/cover64', width: 64 }] } });

async function main() {
  const originalFetch = global.fetch;
  const env = { ...process.env };
  try {
    delete process.env.SPOTIFY_CLIENT_ID; delete process.env.SPOTIFY_CLIENT_SECRET;
    assert.equal((await GET(request('a'))).status, 400, 'too-short queries are rejected');
    global.fetch = async () => { throw Error('must not call Spotify without keys'); };
    assert.equal((await GET(request('white ferrari'))).status, 503, 'unconfigured servers explain that search is not set up');

    process.env.SPOTIFY_CLIENT_ID = 'client'; process.env.SPOTIFY_CLIENT_SECRET = 'secret';
    let tokenCalls = 0, searchCalls = 0;
    global.fetch = async (value, options = {}) => {
      const endpoint = new URL(value);
      if (endpoint.hostname === 'accounts.spotify.com') {
        tokenCalls++;
        assert.equal(options.headers.Authorization, `Basic ${Buffer.from('client:secret').toString('base64')}`);
        assert.equal(options.body, 'grant_type=client_credentials');
        return Response.json({ access_token: 'token', expires_in: 3600 });
      }
      assert.equal(endpoint.hostname, 'api.spotify.com');
      assert.equal(options.headers.Authorization, 'Bearer token');
      if (endpoint.pathname.startsWith('/v1/artists/')) return Response.json({ genres: ['alternative r&b', 'neo soul', 'extra'] });
      searchCalls++;
      assert.equal(endpoint.pathname, '/v1/search');
      assert.equal(endpoint.searchParams.get('type'), 'track');
      assert.ok(Number(endpoint.searchParams.get('limit')) <= 10, 'respects the Development Mode search limit');
      return Response.json({ tracks: { items: [track(id, 'Song', 'Artist'), track('bad', 'Unsafe id', 'Nobody'), { ...track('B'.repeat(22), 'No art', 'Artist 2'), album: { images: [{ url: 'https://evil.test/a.jpg', width: 300 }] } }] } });
    };
    const response = await GET(request('song artist'));
    assert.equal(response.status, 200);
    const { results } = await response.json();
    assert.equal(results.length, 2, 'invalid track ids are dropped');
    assert.deepEqual(results[0], { provider: 'spotify', title: 'Artist – Song', url, trackTitle: 'Song', artist: 'Artist', art, genre: 'alternative r&b, neo soul' });
    assert.equal(results[1].art, undefined, 'unsafe artwork hosts are dropped');
    assert.ok(results.every(result => songEmbed(result)), 'every result embeds as a Spotify track');
    await GET(request('another song'));
    assert.equal(tokenCalls, 1, 'the access token is cached'); assert.equal(searchCalls, 2);

    let record = joinLobbyRecord(createLobbyRecord('ABCDEF', 'Test', 'Host', 'host'), 'Player', 'player').record;
    record = updateLobbyRecord(record, 'host', { phase: 'taste' });
    const saved = updateLobbyRecord(record, 'player', { 'players.p1.taste': { song: results[0].title, tags: ['late night', 'bouncy'], preview: results[0] } });
    assert.equal(saved.room.players.p1.taste.preview.provider, 'spotify', 'Spotify picks save online');
    assert.throws(() => updateLobbyRecord(record, 'player', { 'players.p1.taste': { song: 'Plain text', tags: ['late night', 'bouncy'] } }), /Spotify/, 'a song must be a Spotify pick, never plain text');
    assert.throws(() => updateLobbyRecord(record, 'player', { 'players.p1.taste': { song: 'Apple', tags: ['late night', 'bouncy'], preview: { provider: 'apple', title: 'Apple', url: 'https://music.apple.com/us/song/123' } } }), /Spotify/);
    for (const [key, value] of [['art', 'http://i.scdn.co/a'], ['url', 'https://open.spotify.com/playlist/' + id], ['unexpected', 'x']]) assert.throws(() => updateLobbyRecord(record, 'player', { 'players.p1.taste': { song: 'Song', tags: ['late night', 'bouncy'], preview: { ...results[0], [key]: value } } }));

    global.fetch = async value => { if (new URL(value).hostname === 'accounts.spotify.com') return Response.json({ access_token: 'token', expires_in: 3600 }); throw Error('Spotify offline'); };
    assert.equal((await GET(request('song artist'))).status, 503, 'outages return a friendly error');
  } finally { global.fetch = originalFetch; process.env = env; }
  console.log('PASS: Spotify IDs/embeds, safe media hosts, Spotify search with cached credentials, result validation, outages, and Spotify-only taste saves.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
