import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import worker from '../../cms-oauth-worker/src/index.js';

const site = 'https://site.test';
const token = 'fixture-credential-only';
const env = { GITHUB_CLIENT_ID: 'fixture', GITHUB_CLIENT_SECRET: 'fixture', ALLOWED_ORIGINS: site };
const main = 'a'.repeat(40);
const repo = 'joshrnoll/joshrnoll.github.io';
const files = {};
for (const directory of ['site', 'blog', 'notes']) {
  for (const file of readdirSync('src/content/' + directory)) {
    if (/\.(md|yaml)$/.test(file))
      files[directory + '/' + file] = readFileSync('src/content/' + directory + '/' + file, 'utf8');
  }
}
let ref;
let branch;
let pull;
let expired = false;
let commits = 0;
function github(request, url) {
  assert.equal(request.headers().authorization, 'Bearer ' + token);
  const path = url.pathname.replace('/repos/' + repo, '');
  const body = request.postDataJSON();
  if (expired) return null;
  if (path === '/user') return { login: 'joshrnoll' };
  if (path === '/pulls' && body) {
    assert.equal(body.base, 'main');
    assert.equal(body.draft, true);
    assert.equal(body.head, branch);
    assert.equal(pull, undefined);
    pull = {
      ...body,
      number: 42,
      html_url: 'https://github.com/' + repo + '/pull/42',
      state: 'open',
      base: { ref: 'main' },
      head: { ref: branch, repo: { full_name: repo }, sha: ref },
    };
    return pull;
  }
  if (path === '/pulls') return pull ? [pull] : [];
  if (path === '/pulls/42') return pull;
  if (path === '/git/ref/heads/main') return { object: { sha: main } };
  if (path === '/git/refs') {
    assert.match(body.ref, /^refs\/heads\/cms-revision\//);
    branch = body.ref.slice('refs/heads/'.length);
    ref = body.sha;
    return {};
  }
  if (path.startsWith('/git/ref/heads/cms-revision/')) return ref ? { object: { sha: ref } } : undefined;
  assert.equal(path, '/graphql');
  const { input, ref: expression } = body.variables;
  if (input) {
    assert.equal(input.branch.branchName, branch);
    assert.equal(input.expectedHeadOid, ref);
    for (const file of input.fileChanges.additions) {
      assert.match(file.path, /^astro\/src\/content\/notes\//);
      const text = Buffer.from(file.contents, 'base64').toString();
      assert.ok(!text.includes(token));
      assert.match(text, /Coffee/);
    }
    ref = (++commits === 1 ? 'b' : 'c').repeat(40);
    if (pull) pull.head.sha = ref;
    return { data: { createCommitOnBranch: { commit: { oid: ref } } } };
  }
  const directory = expression.split('/').at(-1);
  const entries = Object.entries(files)
    .filter(([key]) => key.startsWith(directory + '/'))
    .map(([key, text]) => ({ name: key.split('/')[1], object: { isTruncated: false, text } }));
  return { data: { repository: { object: { entries } } } };
}

const browser = await chromium.launch();
try {
  const mobile = process.env.MOBILE === '1';
  const context = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }
      : { viewport: { width: 1280, height: 860 } },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const capture = async (name) => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(500);
      await page.screenshot({
        path: process.env.SHOTS + '/' + (mobile ? 'mobile-' : 'desktop-') + name + '.png',
      });
    }
  };
  // Exercise the actual Worker handshake without contacting an OAuth provider.
  globalThis.fetch = async () => Response.json({ access_token: token });
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.hostname === 'api.github.com') {
      const json = github(request, url);
      return route.fulfill({
        status: expired ? 401 : json === undefined ? 404 : 200,
        json: json ?? {},
        headers: { 'Access-Control-Allow-Origin': site },
      });
    }
    assert.ok(!JSON.stringify(request.headers()).includes(token));
    if (url.hostname === 'cms-oauth.joshrnoll.workers.dev') {
      const response = await worker.fetch(new Request(url, { headers: await request.allHeaders() }), env);
      if (url.pathname === '/auth') {
        const redirect = new URL(response.headers.get('location'));
        assert.equal(redirect.searchParams.get('scope'), 'public_repo');
        const state = redirect.searchParams.get('state');
        return route.fulfill({
          headers: { 'set-cookie': response.headers.get('set-cookie') },
          contentType: 'text/html',
          body: '<script>location.replace("/callback?code=test&state=' + state + '")</script>',
        });
      }
      assert.equal(url.pathname, '/callback');
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    }
    if (url.origin !== site) return route.abort();
    const path = 'dist' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : '');
    return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
  });
  await page.goto(site + '/admin/');
  const frame = page.frameLocator('#site');
  await page.locator('#signin:enabled').waitFor();
  await capture('login');
  await page.click('#signin');
  await page.click('#new-revision');
  await page.fill('#revision-title', 'Coffee notes');
  await page.fill('#revision-description', 'Try a different brewing time.');
  await capture('revision');
  await page.click('#revision-form button[type=submit]');
  await page.click('#new-note');
  const title = frame.locator('[data-cms-note-title][contenteditable=plaintext-only]');
  await title.fill('Coffee notes');
  await frame.locator('.tiptap').fill('Coffee tastes sweeter after it cools.');
  await capture('note');
  const stored = await page.evaluate(async (secret) => {
    const entries = [
      JSON.stringify(localStorage),
      JSON.stringify(sessionStorage),
      document.documentElement.innerHTML,
    ];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        entries.push(JSON.stringify(rows));
      }
      db.close();
    }
    return entries.some((text) => text.includes(secret));
  }, token);
  assert.equal(stored, false);

  await page.reload();
  await page.click('#signin');
  await title.waitFor();
  assert.equal(await title.textContent(), 'Coffee notes');
  await page.click('#save');
  await page.getByText('Saved PR #42').waitFor();
  await frame.locator('.tiptap').fill('Coffee tastes sweeter after two minutes.');
  await page.click('#save');
  await page.getByText('Saved PR #42').waitFor();
  assert.equal(commits, 2);
  await frame.locator('.back-link').click();
  await frame.locator('.blog-card a').filter({ hasText: 'Coffee notes' }).waitFor();
  await capture('archive');
  if (mobile) {
    // Simulate the gap between 100vh and the visible area with browser controls shown.
    const tallBody = await page.addStyleTag({ content: 'body { min-height: calc(100vh + 90px) }' });
    await page.evaluate(() => window.scrollTo({ top: 90, behavior: 'instant' }));
    await frame.locator('body').evaluate(() => window.scrollTo({ top: 360, behavior: 'instant' }));
    const home = frame.locator('.site-brand');
    const bounds = await home.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y < 60, JSON.stringify(bounds));
    await frame.locator('.menu-toggle').tap();
    await frame.locator('.nav-links a[href="/posts/"]').waitFor({ state: 'visible' });
    await home.tap();
    await frame.locator('[data-cms-about]').waitFor();
    await tallBody.evaluate((style) => style.remove());
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await frame.locator('.menu-toggle').tap();
    await frame.locator('.nav-links a[href="/posts/"]').tap();
    await frame.locator('.blog-card a').filter({ hasText: 'Coffee notes' }).waitFor();
  }
  await page.selectOption('#picker', 'main');
  await page.getByText('Main · Read only').waitFor();
  assert.equal(await frame.getByText('Coffee notes').count(), 0);
  await page.click('#more summary');
  await page.click('#signout');
  await page.locator('#signin').waitFor();
  expired = true;
  await page.click('#signin');
  await page.getByText(/authorization expired/).waitFor();
  await capture('expired');
  assert.deepEqual(errors, []);
  console.log(
    'Passed login, local restore, draft PR, second save, archive, Main, logout and expired credentials.',
  );
} finally {
  await browser.close();
}
