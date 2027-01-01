import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import worker from '../../cms-oauth-worker/src/index.js';

const site = 'https://site.test';
const token = 'ghu_fixture-credential-only';
const env = { GITHUB_APP_CLIENT_ID: 'fixture', GITHUB_APP_CLIENT_SECRET: 'fixture', ALLOWED_ORIGINS: site };
let main = 'a'.repeat(40);
const repo = 'joshrnoll/website-drafts';
const files = {};
const blobs = new Map();
const index = {};
for (const directory of ['site', 'blog', 'notes']) {
  const entries = [];
  index[directory] = { entries };
  for (const file of readdirSync('src/content/' + directory)) {
    if (!/\.(md|yaml)$/.test(file)) continue;
    const text = readFileSync('src/content/' + directory + '/' + file, 'utf8');
    files[directory + '/' + file] = text;
    // Match Git's blob IDs so the built editor can reuse published Markdown.
    const oid = createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
    entries.push({ name: file, oid });
    blobs.set(oid, text);
  }
}
const overlay = {};
const publicPath = '/repos/joshrnoll/joshrnoll.github.io';
let publication;
let ref = 'b'.repeat(40);
let expired = false;
let commits = 0;
const notePath = 'astro/src/content/notes/coffee-notes.md';
function github(request, url) {
  assert.equal(request.headers().authorization, 'Bearer ' + token);
  const path = url.pathname.replace('/repos/' + repo, '');
  const body = request.postDataJSON();
  if (expired) return null;
  if (path === '') return { private: true, full_name: repo, node_id: 'private-repo' };
  if (path === '/repos/joshrnoll/joshrnoll.github.io/git/ref/heads/main') return { object: { sha: main } };
  if (path.startsWith(publicPath + '/contents/astro/public/uploads/')) return undefined;
  if (path === '/user') return { login: 'joshrnoll' };
  if (path === '/pulls' && !body) return []; // Whiteboard discovery only
  if (path === '/git/ref/heads/main') return { object: { sha: ref } };
  if (path === '/git/trees/' + ref) {
    return {tree:Object.entries(overlay).map(([path,text],i)=>{
      const sha = (commits*10 + i + 100).toString(16).padStart(40,'0');
      blobs.set(sha,text);
      return {path,sha,type:'blob'};
    })};
  }
  if (path.startsWith('/git/blobs/')) {
    const text=blobs.get(path.split('/').at(-1));
    assert.ok(text);
    return {content:btoa(Array.from(new TextEncoder().encode(text),b=>String.fromCharCode(b)).join(''))};
  }
  if (path === '/commits') return [{sha:ref,commit:{message:'Save site draft'}}];
  assert.equal(path, '/graphql');
  if (body.query.includes('query Index')) {
    for (const dir of Object.keys(index)) {
      assert.ok(body.query.includes(`${dir}: object(expression: "${main}:astro/src/content/${dir}")`));
    }
    return { data: { repository: index } };
  }
  if (body.query.includes('query Blobs')) {
    const repository = {};
    for (const [, alias, oid] of body.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]{40})"\)/g)) {
      assert.ok(blobs.has(oid));
      repository[alias] = { text: blobs.get(oid), isTruncated: false };
    }
    assert.ok(Object.keys(repository).length > 0);
    return { data: { repository } };
  }
  const { input, ref: expression } = body.variables;
  if (input) {
    if (input.branch.repositoryNameWithOwner === 'joshrnoll/joshrnoll.github.io') {
      assert.equal(input.branch.branchName,'main');
      publication='main';
      assert.equal(input.expectedHeadOid, main);
      assert.equal(input.fileChanges.additions.length, 1);
      const file = input.fileChanges.additions[0];
      assert.equal(
        Buffer.from(file.contents, 'base64').toString(),
        overlay[file.path],
      );
      const text = overlay[file.path];
      const oid = createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
      blobs.set(oid,text);
      index.notes.entries.push({name:'coffee-notes.md',oid});
      files['notes/coffee-notes.md'] = text;
      main = 'e'.repeat(40);
      return { data: { createCommitOnBranch: { commit: { oid: main } } } };
    }
    assert.equal(input.branch.repositoryNameWithOwner, repo);
    assert.equal(input.branch.branchName, 'main');
    assert.equal(input.expectedHeadOid, ref);
    for (const file of input.fileChanges.additions) {
      const text = Buffer.from(file.contents, 'base64').toString();
      assert.ok(!text.includes(token));
      if (file.path.startsWith('.cms/bases/')) assert.equal(text, main+'\n');
      else {
        assert.equal(file.path,notePath);
        if (file.path===notePath) assert.match(text, /Coffee/);
      }
      overlay[file.path] = text;
    }
    for (const {path} of input.fileChanges.deletions ?? []) {
      assert.ok(overlay[path]);
      delete overlay[path];
    }
    ref = (++commits + 10).toString(16).padStart(40,'0');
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
  page.setDefaultTimeout(45000);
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
        assert.equal(redirect.searchParams.get('scope'), null);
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
  await page.locator('#new-note:enabled').waitFor();
  assert.equal(await page.locator('#recover').count(), 0);
  await capture('documents');
  await page.click('#new-note');
  const title = frame.locator('[data-cms-note-title][contenteditable=plaintext-only]');
  await title.fill('Coffee notes');
  await frame.locator('.tiptap').fill('Coffee tastes sweeter after it cools.');
  await capture('note');
  const board = page.locator('dialog.board-room');
  const boardButton = name => board.getByRole('button', { name, exact: true }).click();
  await page.click('#more summary');
  await page.click('#whiteboard');
  await board.getByRole('button',{name:'New board'}).waitFor();
  await capture('library');
  await boardButton('New board');
  await page.getByLabel('Board name').fill('Coffee process');
  await page.locator('.board-question button:text-is("Create board")').click();
  await board.locator('.excalidraw canvas').first().waitFor();
  await board.getByText(/Local edits/).waitFor();
  await board.locator('.board-drawing:not([inert])').waitFor();
  if (mobile) await context.setOffline(true);
  // The CMS dialog must leave Excalidraw's icon buttons at their own size and color.
  const drawing = board.locator('.board-drawing .excalidraw-container');
  for (const colorScheme of mobile ? ['light', 'dark'] : ['dark', 'light']) {
    await page.emulateMedia({ colorScheme });
    const theme = colorScheme === 'dark' ? '.theme--dark' : ':not(.theme--dark)';
    await board.locator('.excalidraw-container' + theme).waitFor();
    for (const name of mobile ? ['More tools', 'Undo', 'Redo'] : ['More tools']) {
      const button = drawing.getByRole('button', { name, exact: true });
      assert.equal(await button.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    }
  }
  const bounds = await board.locator('.board-drawing').boundingBox();
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.keyboard.press('r');
  const x = bounds.x + bounds.width * .4, y = bounds.y + bounds.height * .45;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x+100, y+80, {steps: 8});
  await page.mouse.up();
  await capture('whiteboard');
  await boardButton('Export PNG');
  await page.locator('.whiteboard-preview button:enabled:text-is("Use PNG")').waitFor();
  await capture('export');
  await page.locator('.whiteboard-preview button:text-is("Use PNG")').click();
  await page.locator('.board-question button:text-is("Save image")').click();
  await board.getByText(/Export saved/).waitFor();
  await boardButton('Close');
  const editor = frame.locator('.tiptap');
  await editor.press('End');
  await editor.press('Enter');
  await editor.pressSequentially('/site');
  await frame.getByRole('button',{name:'Site images',exact:true}).click();
  await page.locator('.image-grid button').filter({hasText:'Coffee process'}).click();
  await capture('picker');
  await page.click('#image-library button:text-is("Edit original")');
  await board.locator('.excalidraw canvas').first().waitFor();
  await boardButton('Exports');
  await capture('exports');
  await boardButton('Insert');
  await page.getByLabel('Describe this image in your post').fill('Coffee diagram');
  await page.locator('.board-question button:text-is("Insert image")').click();
  await editor.locator('img[alt="Coffee diagram"]').waitFor();
  assert.match(await editor.innerText(), /Coffee tastes sweeter/);
  if (mobile) await context.setOffline(false);
  page.once('dialog', async dialog => {
    assert.match(dialog.message(), /Save these boards privately first/);
    await dialog.dismiss();
  });
  await page.click('#save');
  await page.locator('#save:enabled').waitFor();
  assert.equal(commits, 0);
  await editor.fill('Coffee tastes sweeter after it cools.');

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
  await page.waitForFunction(() => !!document.getElementById('signin').onclick);
  await page.click('#signin');
  await title.waitFor();
  assert.equal(await title.textContent(), 'Coffee notes');
  await page.click('#save');
  await page.getByText('Saved privately').waitFor();
  await frame.locator('.tiptap').fill('Coffee tastes sweeter after two minutes.');
  await page.click('#save');
  await page.getByText('Saved privately').waitFor();
  assert.equal(commits, 2);
  assert.equal(overlay['.cms/bases/notes/coffee-notes.md'], main+'\n');
  await capture('saved');
  await page.reload();
  await page.waitForFunction(() => !!document.getElementById('signin').onclick);
  await page.click('#signin');
  await title.waitFor();
  assert.equal(await title.textContent(), 'Coffee notes');
  assert.equal(publication, undefined);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.click('#publish');
  await page.getByText(/Publication canceled/).waitFor();
  assert.equal(publication, undefined);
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
  assert.equal(await page.locator('#library, #source').count(), 0);
  await frame.locator('.blog-card a').filter({hasText:'Coffee notes'}).click();
  await title.waitFor();
  await frame.locator('.tiptap').fill('Unsaved text');
  await page.click('#more summary');
  page.once('dialog', dialog => dialog.accept());
  await page.click('#discard');
  await frame.locator('.tiptap').getByText('Coffee tastes sweeter after two minutes.').waitFor();
  await page.click('#more summary');
  await capture('actions');
  page.once('dialog', async dialog => {
    assert.match(dialog.message(), /notes\/coffee-notes.md/);
    await dialog.dismiss();
  });
  await page.click('#delete-draft');
  assert.ok(overlay[notePath]);
  page.once('dialog', dialog => dialog.accept());
  await page.click('#more summary');
  await page.click('#publish');
  await page.getByText('Published to main.').waitFor();
  assert.equal(publication, 'main');
  assert.deepEqual(overlay, {});
  assert.equal(await page.inputValue('#picker'), 'notes/coffee-notes.md');
  assert.ok(await page.locator('#delete-draft').isHidden());
  await capture('published');
  await page.click('#more summary');
  await page.click('#signout');
  await page.locator('#signin').waitFor();
  expired = true;
  await page.click('#signin');
  await page.getByText(/authorization expired/).waitFor();
  await capture('expired');
  assert.deepEqual(errors, []);
  console.log(
    'Passed whiteboard export, insertion, login, local restore, private save, second save, remote restore, cancel, publish, archive, private cleanup, published note, logout and expired credentials.',
  );
} finally {
  await browser.close();
}
