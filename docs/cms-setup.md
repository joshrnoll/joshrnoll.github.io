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

## Production setup

The OAuth app uses the existing callback `https://cms-oauth.joshrnoll.workers.dev/callback`. Its client ID and secret are Worker secrets named `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. The Worker requests the public repository scope and permits sessions for the site owner. Session IDs expire after eight hours.

1. Create a Cloudflare Workers KV namespace. Enable the `REVISION_SESSIONS` binding in `cms-oauth-worker/wrangler.toml` with that namespace ID and verify `ALLOWED_ORIGINS`.
2. From `cms-oauth-worker/`, run `npm ci`, `npm test` and `npm run deploy` with the account owner's access. If using a different Worker origin, set `PUBLIC_REVISION_WORKER` for the Astro build and update the GitHub callback.
3. Publish the site and verify sign-in, a test draft PR, reload and sign-out. The production web app and Worker must use the same revision API version. GitHub Pages deploys pushes to main. The PR workflow builds without deploying.
