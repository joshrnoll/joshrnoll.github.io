# Site editor

Open `/admin/` and sign in with GitHub as `joshrnoll`. Choose **New revision**, enter a private title and description, then tap the homepage text or navigate the site to open an article or note. The toolbar also creates new articles and notes.

- On the homepage, edit the browser title, tagline, handwritten name and final lines. Change scratch paper, ink, strike-through and link target using the controls under each scrap. Use the pencil beside a group link to edit its label.
- Use the site navigation to edit Scrapyard, Projects and Homelab directly. Project options include the image, technologies, links, related articles and homepage feature order. Tap About or a Homelab paragraph to edit its Markdown, then tap outside to see formatting.
- Collapse the floating toolbar with the down arrow. The pencil reopens it.
- In a post, type `/` at the start of a paragraph or tap the six dots for block options. Hold the handle and drag to move a block. Select the code language in the active code block. Choose **Site images** to search by folder or filename and reuse an image with its own alt text. Choose **Upload image** for a PNG, JPEG, WebP or GIF up to 5 MB. Keep the combined save request under 8 MiB including base64 encoding.
- **More → Post settings** edits metadata. Clear the hidden setting before publishing. Posts with legacy HTML or tables automatically open in Markdown mode to preserve their formatting.
- Typing autosaves to IndexedDB in this browser. **Save privately** commits to an open private PR in [website-drafts](https://github.com/joshrnoll/website-drafts). Use **More → Open private PR** to collaborate. **Main** shows public main. Sign-out leaves local data on the device.
- **More → Delete revision** asks for confirmation. It closes the private PR, deletes its private branch and clears local edits on this device. For an unsaved revision it only removes the local copy. Public PRs and published files are unaffected. If the PR closes but the branch remains, check for newer edits before retrying. **Discard local edits** leaves the remote revision intact.
- **Publish** is enabled after saving. Review the entire revision, including Markdown comments, image metadata and YAML. Confirming commits the listed files directly to public main. The site changes after deployment. The editor closes the private revision PR and deletes its branch. If cleanup fails, check the public commit before retrying.
- Publishing covers up to 50 changed documents and 20 new referenced UUID uploads. Existing public images keep their current contents. Publish replacements separately.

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

During sign-in the editor downloads `/admin/published.json`, a public copy of the Markdown source of published posts and notes, including frontmatter and comments. The build excludes hidden posts and private revisions. The editor checks Git blob IDs against the requested commit and asks GitHub for any missing text. It keeps up to five private snapshots in memory until sign-out. Reopening a remote revision checks the PR head before reusing a snapshot. Unsaved local edits still take priority.

To measure a successful sign-in and several revision switches, run this in the editor tab’s developer console. Timings stay in that tab.

```js
console.table(performance.getEntriesByType('measure')
  .filter(entry => entry.name.startsWith('cms-'))
  .map(({ name, duration }) => ({ name, ms: Math.round(duration) })))
```

`cms-sign-in` includes time spent in the GitHub popup. `cms-load-after-login` starts when the popup returns a token. Compare the first `cms-switch-revision` for a saved revision with another visit after switching back to Main.

## Working with agents

Private main contains only a template. Follow [the publishing instructions in home-repo](https://github.com/joshrnoll/home-repo/blob/main/AGENTS.md) (`$HOME/repos/home-repo/AGENTS.md`) for the directory layout, branch names, and publishing workflow. Content drafts live in [website-drafts](https://github.com/joshrnoll/website-drafts). The CMS overlays supported files from each private revision on the public commit recorded in .cms-base. Never merge revisions into the template. Give Grokbot a separate GitHub App installation restricted to website-drafts with Contents and Pull requests read/write. Do not share the editor credentials.

If an agent has pushed a newer commit, copy any unsaved edits before discarding the local copy and reopening the private revision. If the same file changed on public main, reconcile the private file manually and update .cms-base to the current public SHA after reviewing all changes. Reopen the revision before publishing.

## Local demo

From `astro/`, run `PUBLIC_REVISION_DEMO=true npm run dev`. Visit `/admin/` and choose **Open demo editor**. The demo reads checkout content and saves revisions in this browser. Production builds always use GitHub.

## Production GitHub App

1. As joshrnoll, [register the private editor App](https://github.com/settings/apps/new?name=joshrnoll-site-editor&url=https%3A%2F%2Fjoshrnoll.com%2Fadmin%2F&callback_urls%5B%5D=https%3A%2F%2Fcms-oauth.joshrnoll.workers.dev%2Fcallback&public=false&webhook_active=false&contents=write&pull_requests=write). Check the callback is https://cms-oauth.joshrnoll.workers.dev/callback. Disable webhooks, keep user token expiration enabled and choose only this account. Grant Contents and Pull requests read/write with mandatory Metadata read. No other permissions are needed.
2. Install on **only** joshrnoll/website-drafts and joshrnoll/joshrnoll.github.io. Generate a client secret. Use the client ID, not the numeric App ID. No private key is required for this user authorization flow.
3. From cms-oauth-worker, sign in to the correct Cloudflare account with Wrangler. Run the commands below and paste values only at the secret prompts. Keep ALLOWED_ORIGINS restricted to https://joshrnoll.com.

```sh
npx wrangler secret put GITHUB_APP_CLIENT_ID
npx wrangler secret put GITHUB_APP_CLIENT_SECRET
npm run deploy
```

4. Coordinate Worker and site rollout. Close older editor tabs before switching. The old editor writes publicly and the new editor rejects legacy OAuth tokens. Open /admin/ in its own tab, sign in, save a non-sensitive test note, verify its PR is private, reload and verify the note. Cancel Publish to avoid creating public content. After verifying the switch, revoke the old OAuth App grant and remove the old GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET Worker secrets.
5. The browser holds a GitHub App user token in memory. Reloading requires login. Sign-out clears this tab's token without revoking the grant. Malicious scripts on the editor origin could exercise the installed permissions on both repositories. Use a trusted device.

## Existing drafts

The new picker does not import old public PRs or browser records under github-draft/. Preserve unsaved text and images before rollout. Transfer existing work into separate private revisions and verify it before closing old PRs or deleting anything. Existing public commits, PRs and previously published images remain public. Hiding a post only affects site rendering.

## Verify a build

From `astro/`, run `npm test`, `npm run build`, `npx playwright install chromium`, then `node tests/editor.mjs`. Repeat with `MOBILE=1 node tests/editor.mjs`. The browser test reads the built files, runs the Worker locally and simulates GitHub. It never publishes a revision.
