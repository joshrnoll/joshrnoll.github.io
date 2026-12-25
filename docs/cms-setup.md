# Site editor

Open `/admin/` and sign in with GitHub as `joshrnoll`. Choose **New revision**, enter the PR title and description, then tap the homepage text or use **Posts** to find an article or note. The toolbar also creates new articles and notes.

- On the homepage, edit the browser title, tagline, handwritten name and final lines. Change scratch paper, ink, strike-through and link target using the controls under each scrap. Use the pencil beside a group link to edit its label.
- Use the site navigation to edit Scrapyard, Projects and Homelab directly. Project options include the image, technologies, links, related articles and homepage feature order. Tap About or a Homelab paragraph to edit its Markdown, then tap outside to see formatting.
- Collapse the floating toolbar with the down arrow. The pencil reopens it.
- In a post, type `/` at the start of a paragraph or tap the six dots for block options. Hold the handle and drag to move a block. Select the code language in the active code block. Choose **Site images** to search by folder or filename and reuse an image with its own alt text. Choose **Upload image** for a PNG, JPEG, WebP or GIF up to 5 MB. Keep the combined save request under 8 MiB including base64 encoding.
- **More → Post settings** edits metadata. A hidden post stays out of production after merge. Markdown mode preserves legacy HTML and tables. Check the GitHub diff before merging, particularly for older Markdown.
- Local changes live in IndexedDB on this device. **Save** commits the changed files and images together and creates or updates a public draft PR. Select Main in the revision picker to view the published branch. Review and merge in GitHub after the site build passes.

## Local demo

From `astro/`, run `PUBLIC_REVISION_DEMO=true npm run dev`. Visit `/admin/` and choose **Open demo editor**. The demo reads checkout content and saves revisions in this browser. Production builds always use GitHub.

## Production sign-in

Use the existing GitHub OAuth app and Cloudflare Worker. The callback stays at `https://cms-oauth.joshrnoll.workers.dev/callback`. The Worker must allow `https://joshrnoll.com` in `ALLOWED_ORIGINS`. Keep the client secret on the Worker. No Worker deployment or KV namespace is needed.

1. Open the editor in its own tab. Allow the GitHub sign-in popup.
2. Review the `public_repo` permission. It can grant write access to other public repositories. The editor checks the account and sends authenticated requests directly to GitHub for this site.
3. Sign in again after reloading. The editor keeps the token in memory. Sign-out clears the token on this page. It does not revoke the GitHub grant or erase local drafts and uploaded images. Use a trusted device.
4. To revoke access, remove the OAuth app under GitHub Settings, Applications, Authorized OAuth Apps. A compromised Worker during login or malicious JavaScript on this origin could capture the token.

## Verify a build

From `astro/`, run `npm test`, `npm run build`, `npx playwright install chromium`, then `node tests/editor.mjs`. Repeat with `MOBILE=1 node tests/editor.mjs`. The browser test reads the built files, runs the Worker locally and simulates GitHub. It never publishes a revision.
