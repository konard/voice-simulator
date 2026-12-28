/* global window, document, Event */
// Run with node experiments/issue-230-player.mjs after installing Playwright
// Chromium. Pass a loopback compare.html URL to check HTTP blob playback.
import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { chromium } from 'playwright';

const local = new URL('../examples/issue-230/compare.html', import.meta.url);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (!response.ok()) {
      errors.push(response.url());
    }
  });
  await page.goto(process.argv[2] ?? local.href);
  await page.evaluate(() => {
    window.starts = [];
    for (const audio of document.querySelectorAll('audio')) {
      audio.addEventListener('playing', () => window.starts.push(audio.id));
    }
  });

  const compare = page.locator('#compare');
  const starts = () => page.evaluate(() => window.starts.splice(0));
  async function playPair(second) {
    await page.locator('#compare:enabled').waitFor();
    await compare.press('Enter');
    await page.waitForFunction(
      () =>
        window.starts.length >= 2 &&
        document.getElementById('compare').textContent.includes('Play')
    );
    assert.deepEqual(await starts(), ['reference', second]);
    assert.equal(await page.locator('#error').textContent(), '');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320
    );
    console.log(
      await page.locator('#selection').innerText(),
      second,
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('audio'), (audio) => [
          audio.id,
          audio.currentTime,
        ]).filter(([, time]) => time > 0)
      )
    );
  }
  await playPair('model');
  await page.selectOption('#variant', { index: 1 });
  await playPair('paths');
  await page.selectOption('#variant', { index: 3 });
  await playPair('tube');
  await page.selectOption('#repeat', 'LJ001-0007');
  await playPair('tube');
  assert.match(
    await page.locator('#tubeLink').getAttribute('href'),
    /LJ001-0007-book-0\.19-tube\.wav$/
  );
  await page.selectOption('#variant', { index: 1 });
  assert.match(
    await page.locator('#pathsLink').getAttribute('href'),
    /LJ001-0007-book-0\.19-paths\.wav$/
  );
  await playPair('paths');

  // Changing selections during the intermission must cancel the queued B.
  await compare.click();
  await page.waitForFunction(() =>
    document.getElementById('status').textContent.includes('Up next')
  );
  await page.locator('#words button').first().click();
  assert.equal(
    await page.locator('#variant').inputValue(),
    'Text only · baseline'
  );
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
  assert.deepEqual(await starts(), ['reference']);

  // Altering an option value cannot change file paths.
  await page.locator('#clip').evaluate((select) => {
    const option = [...select.options].find((item) => item.value === 'yellow');
    option.value = '../untrusted';
    option.selected = true;
    select.dispatchEvent(new Event('change'));
  });
  assert.match(
    await page.locator('#tracks').getAttribute('href'),
    /annotations\/yellow\.json\.gz$/
  );
  await page.getByRole('button', { name: 'fish', exact: true }).click();
  await playPair('model');
  await page.selectOption('#variant', { index: 2 });
  await playPair('articulated');
  await page.selectOption('#variant', { index: 1 });
  await playPair('fullFit');
  assert.match(
    await page.locator('#guidedLink').getAttribute('href'),
    /yellow-cleaner\.wav$/
  );
  await page.selectOption('#clip', 'LJ001-0009');
  await page.getByRole('button', { name: 'purpose,', exact: true }).click();
  await playPair('fullFit');
  assert.ok(
    await page
      .locator('#fullFit')
      .evaluate((audio) => audio.currentTime > 2 && audio.currentTime < 2.25)
  );
  await page.selectOption('#variant', { index: 2 });
  await playPair('articulated');
  await page.selectOption('#variant', { index: 3 });
  await playPair('tube');
  assert.ok(
    await page
      .locator('#tube')
      .evaluate((audio) => audio.currentTime > 2 && audio.currentTime < 2.25)
  );
  await page.selectOption('#variant', { index: 4 });
  assert.equal(await page.locator('#bTime').textContent(), '554 ms');
  assert.match(
    await page.locator('#narrationLink').getAttribute('href'),
    /LJ001-0009-narrated\.wav$/
  );
  await playPair('narrated');
  assert.ok(
    await page
      .locator('#narrated')
      .evaluate((audio) => audio.currentTime >= 1.808 && audio.currentTime < 2)
  );
  await page.getByRole('button', { name: 'Whole phrase', exact: true }).click();
  assert.equal(await page.locator('#bTime').textContent(), '1748 ms');
  assert.equal(await page.locator('#clip option').count(), 20);
  await page.selectOption('#clip', 'LJ001-0102');
  await page.getByRole('button', { name: 'book', exact: true }).click();
  assert.equal(await page.locator('#repeat option').count(), 3);
  await playPair('narrated');
  await page.selectOption('#variant', { index: 3 });
  assert.match(
    await page.locator('#tubeLink').getAttribute('href'),
    /LJ001-0102-tube-5[.]wav$/
  );
  await playPair('tube');
  await page.selectOption('#variant', { index: 4 });
  await page.selectOption('#clip', 'LJ001-0008');
  assert.equal(
    await page.locator('#variant').evaluate((menu) => menu.selectedIndex),
    0
  );
  assert.ok(await page.locator('#narration').isHidden());
  await page.locator('#compare:enabled').waitFor();
  await compare.click();
  await compare.click();
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('audio')].every((audio) => audio.paused)
    )
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
