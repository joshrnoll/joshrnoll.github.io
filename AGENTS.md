# AGENTS.md / CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) and other AI agents when working with code in this repository.

## Project Overview

This is Josh Noll's personal website at `https://joshrnoll.com`. The Astro site lives in `astro/`. `resume/` contains the resume, and `homelab-diagram/` contains the current diagram and viewer.

## Commands

Build the complete site from the repository root:

```bash
bash scripts/build-site.sh
SKIP_RESUME_BUILD=1 bash scripts/build-site.sh  # reuse committed resume output
```

The output is in `astro/dist/`.

Astro-only commands should be run from the `astro/` directory:

```bash
npm run dev       # Start dev server at localhost:4321
npm run build     # Build production site to ./dist/
npm run preview   # Preview production build locally
npm run test      # Run vitest tests (vitest run)
```

## Architecture

### Tech Stack

- **Astro 6.1.1** — static site generator with file-based routing
- **TypeScript** (strict mode) — all source files are type-checked
- **Vitest** — testing framework
- **Fuse.js** — client-side search (generates `search-index.json` at build time)

### Content Collections

Content is managed via Astro's content collections, configured in `astro/src/content.config.ts`:

- **blog** — markdown posts in `src/content/blog/`, schema-validated with Zod (title, date, draft, author, tags, description, toc, image, slug)
- **notes** — markdown snippets in `src/content/notes/`, lighter schema (title, date, draft, tags, description)
- **home**, **scraps**, **homelab**, **projects** — page copy for the homepage, scraps (homepage wall and `/scrapyard/`), `/homelab/`, and the project list plus homepage featured picks, one YAML file each in `src/content/site/`. Keep the document editor in sync with these schemas. Markdown fields render through `src/lib/markdown.ts`.

Draft posts (`draft: true` in frontmatter) are excluded from production builds.

### Key Directories

| Path | Purpose |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `astro/` | Astro site source |
| `astro/src/pages/` | File-based routing — each `.astro` file is a route |
| `astro/src/components/` | Reusable UI components (NavBar, BlogCard, SearchBar, TagBadge, TypingAnimation, etc.) |
| `astro/src/layouts/` | Page templates: `BaseLayout` and `BlogPostLayout` |
| `astro/src/styles/` | `global.css` and `prose.css` (markdown content styling) |
| `astro/src/utils/` | Utility functions; `tags.ts` has unit tests in `tags.test.ts` |
| `astro/public/` | Static assets copied as-is to output |
| `astro/src/pages/admin/` | Document editor at `/admin/` and the writing canvas. Client logic is in `src/lib/revision-editor.ts`, `cms-home.ts`, and `note-editor.ts`. |
| `resume/` | Resume source (`resume.yaml`) and generated site files. See `resume/AGENTS.md`. |
| `homelab-diagram/` | Homelab topology diagram, SVGs, and viewer. See `homelab-diagram/README.md`. |
| `scripts/build-site.sh` | Full site build: diagram assets, resume, then Astro |
| `cms-oauth-worker/` | Cloudflare Worker for the CMS GitHub login; setup in `docs/cms-setup.md` |

### Build & Deployment

- **Full build**: `bash scripts/build-site.sh` copies diagram assets, builds the resume unless `SKIP_RESUME_BUILD=1`, then builds Astro into `astro/dist/`
- **Output format**: `directory` — routes build to `/slug/index.html`
- **Trailing slashes**: always enabled (configured in `astro.config.mjs`)
- **Deployment**: GitHub Pages deploys from `main` using `.github/workflows/pages.yml`
- **Pull requests**: `.github/workflows/revision-check.yml` builds the site and runs tests

### Site URL

`https://joshrnoll.com`

## CMS feature parity

The web editor at `/admin/` provides the Astro editor source bundled by `my-cms-app` on iOS, macOS, and Linux. Follow the shared CMS parity guidance in `$HOME/repos/home-repo/AGENTS.md`. When changing CMS behavior, content schemas, draft handling, or the OAuth Worker, check `$HOME/repos/my-cms-app/AGENTS.md` and update the native integration as needed. When updating the Worker, check the native sign-in routes in `my-cms-app/worker.patch` and keep them compatible.

Use the web editor checks in [CMS setup](docs/cms-setup.md), including the narrow browser viewport for layout changes. Verify the changed workflow in the native apps using their own checks.

## Content publishing

Content flow goes through `joshrnoll/website-drafts`. Unless the user explicitly asks you to write content directly to `joshrnoll/joshrnoll.github.io`, save one draft per document and its images on private `website-drafts/main` with the public base SHA in `.cms/bases/<path relative to astro/src/content/>`.

For detailed guidance on publishing content, read `joshrnoll/home-repo` `AGENTS.md` at `$HOME/repos/home-repo/AGENTS.md` or [https://github.com/joshrnoll/home-repo](https://github.com/joshrnoll/home-repo). That repository is the single source of truth for the publishing workflow.

This repository is public, including draft PRs and files marked `draft: true`. Keep private history and editorial discussion in the drafts repository. Never merge legacy revisions or whiteboards into main. See [CMS setup](docs/cms-setup.md) for the editor and publishing workflow.
