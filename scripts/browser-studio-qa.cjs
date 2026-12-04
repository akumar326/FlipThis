// Local practice only; Spotify search is mocked (it needs server keys), embeds are real. No Firebase writes/deployment.
const { chromium, expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const base = process.env.FLIPTHIS_QA_URL || 'http://127.0.0.1:3000';
const results = [{ provider: 'spotify', title: 'John Legend – All of Me', url: 'https://open.spotify.com/track/3U4isOIWM3VvDubwSI3y7a', artist: 'John Legend', trackTitle: 'All of Me', genre: 'pop soul' }];
const cell = (page, lane, bar) => page.locator(`[data-arrangement-lane="${lane}"][data-bar="${bar - 1}"]`);
async function paint(page, lane, first, last) {
  const start = cell(page, lane, first); await start.scrollIntoViewIfNeeded();
  const from = await start.boundingBox(), to = await cell(page, lane, last).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: Math.abs(last - first) * 5 });
  await page.mouse.up();
}
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  try {
    const context = await browser.newContext();
    await context.route('**/api/lobbies', route => route.fulfill({ json: { online: false } }));
    await context.route('**/api/song-search**', route => route.fulfill({ json: { results } }));
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await context.route('https://fonts.gstatic.com/**', route => route.abort());
    const host = await context.newPage(), player = await context.newPage(), peer = await context.newPage();
    for (const page of [host, player, peer]) page.on('pageerror', error => errors.push(error.message));
    await host.goto(base);
    await host.getByRole('button', { name: 'Create a lobby', exact: true }).click();
    await host.getByLabel('Lobby name').fill('Studio rehearsal');
    await host.getByLabel('Your name', { exact: true }).fill('Host');
    await host.getByRole('button', { name: 'Create lobby and host' }).click();
    await expect(host.getByLabel('Lobby invite link')).toHaveValue(/^https?:\/\//);
    const invite = await host.getByLabel('Lobby invite link').inputValue();
    for (const [page, name] of [[player, 'Maya'], [peer, 'Rae']]) {
      await page.goto(invite); await page.getByLabel('Your name', { exact: true }).fill(name);
      await page.getByRole('button', { name: 'Join battle', exact: true }).click();
      await page.getByRole('heading', { name: `You’re in, ${name}.` }).waitFor();
      await page.getByRole('heading', { name: 'How a battle works' }).waitFor();
    }
    await player.getByRole('button', { name: /^Open chat/ }).click();
    await player.getByLabel('Your message', { exact: true }).fill('hello');
    await player.getByLabel('Your message', { exact: true }).press('Space');
    assert.equal(await player.getByLabel('Your message', { exact: true }).inputValue(), 'hello ');
    await host.getByRole('button', { name: 'Fill to 4 with demo players', exact: true }).click();
    await player.locator('.chat-message').filter({ hasText: '(demo)' }).first().waitFor({ timeout: 22000 });
    assert.equal(await player.locator('.chat-message').filter({ hasText: '(demo)' }).count(), 1, 'demo chat is paced instead of a burst');
    const dock = await player.locator('.chat-dock').evaluate(element => { const style = getComputedStyle(element), rect = element.getBoundingClientRect(); return { position: style.position, frosted: (style.backdropFilter || style.webkitBackdropFilter || '').includes('blur'), right: window.innerWidth - rect.right, bottom: window.innerHeight - rect.bottom }; });
    assert.equal(dock.position, 'fixed'); assert.ok(dock.frosted, 'chat is frosted glass'); assert.ok(dock.right < 40 && dock.bottom < 40, 'chat sits in the bottom-right corner');
    await player.getByRole('button', { name: 'Minimize chat' }).click();
    await host.getByRole('button', { name: 'Next: Taste Drop', exact: true }).click();
    assert.equal(await player.getByLabel('Spotify song link').count(), 0, 'no link pasting');
    for (const page of [player, peer]) {
      await page.getByLabel('Search for your favorite song', { exact: true }).fill('all of me');
      await page.getByRole('button', { name: 'Select John Legend – All of Me', exact: true }).click();
      await expect(page.locator('.song-picked iframe.spotify-embed')).toHaveAttribute('src', /open\.spotify\.com\/embed\/track\/3U4isOIWM3VvDubwSI3y7a/);
      await expect(page.getByLabel('Vibe 1', { exact: true })).toHaveValue('', { timeout: 1000 });
      await expect(page.getByRole('button', { name: 'Drop it on the wall', exact: true })).toBeEnabled();
      await page.getByLabel('Vibe 1', { exact: true }).fill('late night');
      await page.getByLabel('Vibe 2', { exact: true }).fill('quiet wonder');
      await page.getByRole('button', { name: 'Drop it on the wall', exact: true }).click();
      await page.getByText('Your taste is on the wall.', { exact: false }).waitFor();
    }
    // Every wall entry (two people + two demo seats) is a Spotify embed, never plain text.
    await expect(player.locator('.wall-card iframe.spotify-embed')).toHaveCount(4);
    assert.equal(await player.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), true, 'Taste Drop fits without page scrolling');
    await host.getByRole('button', { name: 'Next: Battle Sample', exact: true }).click();
    for (const page of [player, peer]) await page.getByRole('button', { name: 'I’m ready for the battle', exact: true }).click();
    await host.getByRole('button', { name: 'Next: Flip', exact: true }).click();
    await player.getByRole('button', { name: 'Play beat', exact: true }).waitFor();
    assert.ok(await player.evaluate(() => document.querySelector('.page-scroll') && document.querySelector('.arrangement-cell').getBoundingClientRect().height >= 88), 'the studio uses full-size cells and normal page scrolling');
    // Each lane defaults to a sound; no sound selection is necessary.
    await cell(player, 'sample', 1).click();
    await expect(cell(player, 'sample', 1)).toHaveAttribute('aria-pressed', 'true');
    await cell(player, 'sample', 1).click();
    await expect(cell(player, 'sample', 1)).toHaveAttribute('aria-pressed', 'false');
    await paint(player, 'sample', 1, 4);
    for (let bar = 1; bar <= 4; bar++) await expect(cell(player, 'sample', bar)).toHaveAttribute('aria-pressed', 'true');
    await paint(player, 'sample', 2, 3);
    for (let bar = 2; bar <= 3; bar++) await expect(cell(player, 'sample', bar)).toHaveAttribute('aria-pressed', 'false');
    await cell(player, 'chords', 1).focus(); await player.keyboard.press('Enter');
    await expect(cell(player, 'chords', 1)).toHaveAttribute('aria-pressed', 'true');
    // Space while a cell/button is focused must control audio, never edit it.
    await player.keyboard.press('Space');
    await expect(player.getByRole('button', { name: 'Stop beat', exact: true })).toBeVisible();
    await expect(cell(player, 'chords', 1)).toHaveAttribute('aria-pressed', 'true');
    await player.waitForTimeout(2200);
    await player.getByRole('button', { name: '⟲ From bar 1', exact: true }).click();
    await expect(player.getByText('Playing · Bar 1/16', { exact: true })).toBeVisible();
    await player.keyboard.press('Space');
    await expect(player.getByRole('button', { name: 'Play beat', exact: true })).toBeVisible();
    // Clicking a bar number plays from that bar.
    await player.getByRole('button', { name: 'Play from bar 9', exact: true }).click();
    await expect(player.getByText(/^Playing · Bar (9|10)\/16$/)).toBeVisible({ timeout: 4000 });
    // Tapping a sound while playing only selects it: no preview on top of the beat.
    await player.getByRole('group', { name: 'Melody lane', exact: true }).locator('.sound-pill').first().click();
    await player.getByText(/Previews are muted while your beat plays/).waitFor();
    await player.keyboard.press('Space');
    await expect(player.getByRole('button', { name: 'Play beat', exact: true })).toBeVisible();
    const samplePill = player.getByRole('group', { name: 'Sample lane', exact: true }).locator('.sound-pill').nth(1);
    await samplePill.dragTo(cell(player, 'sample', 2));
    await expect(cell(player, 'sample', 2)).toHaveAttribute('aria-pressed', 'true');
    // One drum pattern by default; a second pattern can be built and placed per bar.
    assert.equal(await player.getByRole('button', { name: /^Edit pattern/ }).count(), 0, 'single-pattern users see no pattern tabs');
    await expect(cell(player, 'drums', 4)).toHaveText('●');
    await player.getByRole('button', { name: '+ New pattern', exact: true }).click();
    await player.getByRole('heading', { name: 'Drum pattern B · 8 steps' }).waitFor();
    await player.getByRole('button', { name: 'Clap step 2', exact: true }).click();
    await cell(player, 'drums', 4).click();
    await expect(cell(player, 'drums', 4)).toHaveText('B');
    await expect(cell(player, 'drums', 5)).toHaveText('A');
    await player.getByRole('button', { name: 'Select drum pattern A', exact: true }).dragTo(cell(player, 'drums', 4));
    await expect(cell(player, 'drums', 4)).toHaveText('A');
    await player.getByRole('button', { name: 'Select drum pattern B', exact: true }).dragTo(cell(player, 'drums', 8));
    await expect(cell(player, 'drums', 8)).toHaveText('B');
    await player.getByRole('button', { name: 'Submit beat', exact: true }).click();
    await expect(cell(player, 'sample', 1)).toBeDisabled();
    await player.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await expect(cell(player, 'sample', 1)).toBeEnabled();
    await player.getByRole('button', { name: 'Submit beat', exact: true }).click();
    // Add the second real player's minimum sample bars, with two demo beats already in.
    await cell(peer, 'sample', 1).click(); await cell(peer, 'sample', 2).click(); await cell(peer, 'chords', 1).click();
    await peer.getByRole('button', { name: 'Submit beat', exact: true }).click();
    await host.getByRole('button', { name: 'Next: Vote', exact: true }).click();
    // Each submission keeps one letter across all of a voter's matchups.
    const seen = new Map();
    await player.getByRole('button', { name: /^Pick Beat [A-Z]$/ }).first().waitFor();
    for (let i = 0; i < 6; i++) {
      const picks = player.getByRole('button', { name: /^Pick Beat [A-Z]$/ });
      if (!(await picks.count())) break;
      const letters = await player.locator('.beat-letter').allInnerTexts();
      for (const letter of letters) seen.set(letter, (seen.get(letter) || 0) + 1);
      if (i === 0) {
        // Timeline: click to jump; pause and play again resumes instead of restarting.
        const player0 = player.locator('.choice').first();
        const timeline = player0.locator('.timeline');
        // Start playing, then seek: the playhead must never bounce back to bar 1.
        await player0.getByRole('button', { name: /^Play Beat/ }).click();
        await expect(timeline).toHaveAttribute('aria-valuenow', /^[1-3]$/, { timeout: 4000 });
        await timeline.evaluate(element => {
          window.__seekValues = [];
          new MutationObserver(() => window.__seekValues.push(element.getAttribute('aria-valuenow'))).observe(element, { attributes: true, attributeFilter: ['aria-valuenow'] });
        });
        await timeline.click({ position: { x: (await timeline.boundingBox()).width * 0.75, y: 12 } });
        await expect(timeline).toHaveAttribute('aria-valuenow', /^(13|14)$/, { timeout: 4000 });
        await player.waitForTimeout(400);
        const values = await player.evaluate(() => window.__seekValues);
        assert.ok(values.length && values.every(value => Number(value) >= 12), `playhead jumped straight to the target (saw ${values.join(', ')})`);
        await player0.getByRole('button', { name: /^Pause Beat/ }).click();
        const pausedAt = await player0.locator('.timeline').getAttribute('aria-valuenow');
        await player.waitForTimeout(600);
        await player0.getByRole('button', { name: /^Resume Beat/ }).click();
        await player.waitForTimeout(300);
        assert.ok(Number(await player0.locator('.timeline').getAttribute('aria-valuenow')) >= Number(pausedAt), 'resuming continues from the paused bar instead of restarting');
        await player0.getByRole('button', { name: /^Pause Beat/ }).click();
      }
      await picks.first().click();
      await player.getByText(/Saving your vote/).waitFor({ state: 'detached' });
    }
    assert.ok([...seen.values()].some(count => count > 1), 'the same lettered beat reappears with the same letter');
    await host.getByRole('button', { name: 'Next: Reveal', exact: true }).click();
    await expect(player.locator('.podium-col')).toHaveCount(3);
    assert.equal(await player.getByText(/%|reviews/).count(), 0, 'no percentages or review counts');
    await expect(player.locator('.points').first()).toHaveText(/^\d+ pts$/);
    await expect(player.locator('.podium-medal')).toHaveCount(3);
    await player.locator('.podium .comments-toggle').first().click();
    await expect(player.locator('.podium-comments')).toHaveCount(1);
    await player.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(player.locator('.podium-comments')).toHaveCount(0);
    await player.getByRole('button', { name: /^Open chat/ }).click();
    await player.getByLabel('Your message', { exact: true }).fill('Nice');
    await player.getByLabel('Your message', { exact: true }).press('Space');
    assert.equal(await player.getByLabel('Your message', { exact: true }).inputValue(), 'Nice ');
    await host.getByRole('button', { name: 'Next: Flip Back', exact: true }).click();
    await player.getByRole('button', { name: 'Done', exact: true }).waitFor();
    await player.locator('.studio-banner').getByText('Rae', { exact: true }).waitFor();
    await player.getByText('Same artist: John Legend', { exact: false }).first().waitFor();
    assert.equal(await player.locator('.comments-toggle, .comments').count(), 0, 'no comments during Flip Back');
    assert.ok(await player.getByRole('group', { name: 'Chords lane', exact: true }).locator('.sound-pill').count() >= 2, 'partner’s sounds are available alongside your own');
    const before = await cell(player, 'sample', 1).getAttribute('aria-pressed');
    await cell(player, 'sample', 1).click();
    await expect(cell(player, 'sample', 1)).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await player.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(cell(player, 'sample', 1)).toBeDisabled();
    await player.screenshot({ path: '/private/tmp/flipthis-studio-updated.png', fullPage: true });
    assert.deepEqual(errors, [], 'no uncaught errors');
    console.log('PASS: local host + players, frosted bottom-right chat, paced bot chat, Spotify search-and-select with embeds, manual vibes, one-screen Taste Drop, full-size scrolling studio, click/remove, paint/erase, keyboard, restart, play from a bar number, previews muted during playback, drum patterns (add, place, drag), submit lock, lettered voting with seekable (no bounce), resumable playback, game-show podium with points and click-to-open comments, and Flip Back without comments.');
    await context.close();
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
