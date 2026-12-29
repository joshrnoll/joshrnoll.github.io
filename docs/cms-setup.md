# Site editor

Open `/admin/` and sign in with GitHub as `joshrnoll`. Tap the homepage text or navigate the site to open an article or note. The toolbar also creates new articles and notes.

- On the homepage, edit the browser title, tagline, handwritten name and final lines. Change scratch paper, ink, strike-through and link target using the controls under each scrap. Use the pencil beside a group link to edit its label.
- Use the site navigation to edit Scrapyard, Projects and Homelab directly. Project options include the image, technologies, links, related articles and homepage feature order. Tap About or a Homelab paragraph to edit its Markdown, then tap outside to see formatting.
- Collapse the floating toolbar with the down arrow. The pencil reopens it.
- In a post, type `/` at the start of a paragraph or tap the six dots for block options. Hold the handle and drag to move a block. Select the code language in the active code block. Choose **Site images** to search by folder or filename and reuse an image with its own alt text. Choose **Upload image** for a PNG, JPEG, WebP or GIF up to 5 MB. Keep the combined save request under 8 MiB including base64 encoding.
- **More → Post settings** edits metadata. Clear the hidden setting before publishing. Posts with legacy HTML or tables automatically open in Markdown mode to preserve their formatting.
- Typing autosaves to IndexedDB on this device. **Save privately** commits one document to [website-drafts](https://github.com/joshrnoll/website-drafts) on main. Open that document on another device to continue. Sign-out leaves local data on the device.
- **Discard local edits** restores the saved copy. **More → Delete draft** removes the private draft after confirmation. Neither action changes published files.
- **Publish** is available after saving. Check the document, including HTML comments, image metadata and YAML. Confirm the paths to commit them directly to public main. The editor removes the private draft after publishing. If cleanup fails, verify the public commit before removing the remaining draft.
- Publishing includes only the selected document and its referenced uploads. Existing public images keep their current contents. Publish replacements separately.

## Whiteboard

Open **More** and choose **Whiteboard**. In a post, use the Whiteboard block command to return a diagram to the insertion point. The apps also offer Whiteboard alongside Writing.

1. Choose **New board**, name it and draw or add a screenshot. The editor autosaves locally. Closing the board keeps your work on that device.
2. Use **Export PNG** to preview the whole drawing, a selection or a frame. Choose a smaller size if the PNG exceeds 5 MB. The library receives a flattened image. Review the pixels for sensitive details before publishing.
3. Choose **Save privately** to sync the board, source assets and export history to one open PR on `cms-whiteboard/<uuid>` in `website-drafts`. Never merge that PR. It stays open when you publish a post. If you save a post that uses an unsaved export, confirm the board save first.
4. In **Site images**, select a diagram and describe it for this post or mark it decorative. **Edit original** opens the linked board. If another device changes a private export, save the draft privately again to refresh its copy before publishing.
5. In **Exports**, choose **Update** to reuse an image URL. For a live image, review the comparison and known references, then confirm **Publish replacement**. This updates the same URL everywhere. Readers may see cached copies. **Restore PNG** republishes a previous version. **Open as new board** copies a drawing snapshot into a separate board.
6. **Delete board** removes editable files and snapshots from the current board. Exported PNGs remain available. Earlier Git commits and local copies on other devices can retain originals.

While offline, keep the editor open. You can draw and export locally once the drawing tools have loaded. Reconnecting does not save to GitHub. Signing out leaves local data on the device.

## Editor performance

During sign-in the editor downloads `/admin/published.json`, a public copy of the Markdown source of published posts and notes, including frontmatter and comments. The build excludes hidden posts and private drafts. The editor checks Git blob IDs against the requested commit and asks GitHub for any missing text. Unsaved local edits take priority.

To measure a successful sign-in and several document switches, run this in the editor tab’s developer console. Timings stay in that tab.

```js
console.table(performance.getEntriesByType('measure')
  .filter(entry => entry.name.startsWith('cms-'))
  .map(({ name, duration }) => ({ name, ms: Math.round(duration) })))
```

`cms-sign-in` includes time spent in the GitHub popup. `cms-load-after-login` starts when the popup returns a token.

## Working with agents

Follow [the publishing instructions in home-repo](https://github.com/joshrnoll/home-repo/blob/main/AGENTS.md). Keep one file per draft at the public path on private main. When creating a draft, record the public commit SHA and a newline in `.cms/bases/<path relative to astro/src/content/>`. For example, `astro/src/content/site/home.yaml` uses `.cms/bases/site/home.yaml`. Preserve that value across saves.

If another device or agent changed the draft, copy your unsaved work before reopening it. Reconcile conflicting public edits before updating that document's base SHA. Give writing agents access only to the private repository. Never share editor credentials.

## Local demo

From `astro/`, run `PUBLIC_REVISION_DEMO=true npm run dev`. Visit `/admin/` and choose **Open demo editor**. The demo reads checkout content and saves drafts in this browser. Production builds always use GitHub.

## Production GitHub App

1. As joshrnoll, [register the private editor App](https://github.com/settings/apps/new?name=joshrnoll-site-editor&url=https%3A%2F%2Fjoshrnoll.com%2Fadmin%2F&callback_urls%5B%5D=https%3A%2F%2Fcms-oauth.joshrnoll.workers.dev%2Fcallback&public=false&webhook_active=false&contents=write&pull_requests=write). Check the callback is https://cms-oauth.joshrnoll.workers.dev/callback. Disable webhooks, keep user token expiration enabled and choose only this account. Grant Contents and Pull requests read/write with mandatory Metadata read. No other permissions are needed.
2. Install on **only** joshrnoll/website-drafts and joshrnoll/joshrnoll.github.io. Generate a client secret. Use the client ID, not the numeric App ID. No private key is required for this user authorization flow.
3. From cms-oauth-worker, sign in to the correct Cloudflare account with Wrangler. Run the commands below and paste values only at the secret prompts. Keep ALLOWED_ORIGINS restricted to https://joshrnoll.com.

```sh
npx wrangler secret put GITHUB_APP_CLIENT_ID
npx wrangler secret put GITHUB_APP_CLIENT_SECRET
npm run deploy
```

4. Coordinate Worker and site rollout. Close older editor tabs before switching. The old editor writes publicly and the new editor rejects legacy OAuth tokens. Open /admin/ in its own tab, sign in, save a non-sensitive test note, verify the document and base file on private main, reload and verify the note. Cancel Publish to avoid creating public content. After verifying the switch, revoke the old OAuth App grant and remove the old GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET Worker secrets.
5. The browser holds a GitHub App user token in memory. Reloading requires login. Sign-out clears this tab's token without revoking the grant. Malicious scripts on the editor origin could exercise the installed permissions on both repositories. Use a trusted device.

## Existing drafts

Close old tabs and update installed apps before editing. For each open legacy revision, copy each changed document, its referenced private uploads and the value of `.cms-base` into the corresponding paths on private main. Reconcile competing copies manually. Verify the saved files before closing the old PR without merging. Leave whiteboard PRs open. Keep local edits and images until you verify their recovery.

## Verify a build

From `astro/`, run `npm test`, `npm run build`, `npx playwright install chromium`, then `node tests/editor.mjs`. Repeat with `MOBILE=1 node tests/editor.mjs`. The browser test reads the built files, runs the Worker locally and simulates GitHub. It never publishes content.
