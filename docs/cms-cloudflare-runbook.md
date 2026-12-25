# Activate GitHub App sign-in for the private CMS

Use the Cloudflare dashboard. No CLI login or Cloudflare API token is needed. This procedure activates the Worker first. New sign-ins from the old editor will fail until the updated Astro site ships. The public website stays available.

## 1. Check the target and preserve work

- Copy any unsaved text and images to private storage, then sign out and close all editor tabs. Existing tokens can still save publicly. The updated editor uses a separate browser storage namespace.
- In the [Cloudflare dashboard](https://dash.cloudflare.com/), select the **personal account**. Open **Workers & Pages → cms-oauth**. Verify the exact production address is **https://cms-oauth.joshrnoll.workers.dev**. Stop if it differs. Arrowhead Research has a different Worker with the same name.
- Under **Deployments**, record the current active version ID for rollback. Under **Settings → Variables and Secrets**, verify that ALLOWED_ORIGINS is exactly https://joshrnoll.com. Keep the existing GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET for now.
- Under [GitHub App settings](https://github.com/settings/apps), edit the CMS App. Verify the callback is exactly https://cms-oauth.joshrnoll.workers.dev/callback. Under [Installed GitHub Apps](https://github.com/settings/installations), verify access is limited to website-drafts and joshrnoll.github.io with Contents and Pull requests read/write and Metadata read.

## 2. Add the new secrets

On the GitHub App's General page, copy the **Client ID** and generate a client secret if needed. Store the secret in your password manager when GitHub displays it. The numeric App ID, installation ID and private key are not used.

In the personal Worker's **Settings → Variables and Secrets → Add**, select **Secret** for both entries. Use **Add variable** for the second entry.

| Name | Value |
| --- | --- |
| GITHUB_APP_CLIENT_ID | GitHub App Client ID |
| GITHUB_APP_CLIENT_SECRET | GitHub App client secret |

Select **Deploy**. This applies the bindings to the existing code. Leave the old names intact. Never paste credentials into the source editor, terminal command line or chat. See [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

## 3. Activate the new Worker

1. Open [the Worker source](../cms-oauth-worker/src/index.js) from the private CMS implementation branch. Verify it uses GITHUB_APP_CLIENT_ID and rejects requests containing scope. Copy the entire file. It is a standalone JavaScript module with no imports.
2. In the personal Worker, choose **Edit code**. Replace the entry module contents with the copied source. Keep the existing module filename, workers.dev address and settings.
3. Select **Deploy** and confirm the new version serves 100% of traffic. Record its version ID. Old editor sign-ins are now blocked.

## 4. Verify before switching the site

Run this from astro/ with Node 22. The check does not follow redirects or display state cookies or token values.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const origin = 'https://cms-oauth.joshrnoll.workers.dev';
const get = path => fetch(origin + path, { redirect: 'manual' });
const old = await get('/auth?provider=github&scope=public_repo');
assert.equal(old.status, 400, 'Legacy login should be blocked');
const login = await get('/auth?provider=github');
assert.equal(login.status, 302, 'Expected GitHub redirect');
const url = new URL(login.headers.get('location'));
assert.equal(url.origin + url.pathname, 'https://github.com/login/oauth/authorize');
assert.equal(url.searchParams.get('redirect_uri'), origin + '/callback');
assert.ok(url.searchParams.get('client_id'));
assert.ok(url.searchParams.get('state'));
assert.equal(url.searchParams.has('scope'), false);
assert.match(login.headers.get('set-cookie') ?? '', /cms_app_state=/);
assert.match(await (await get('/callback')).text(), /authorization:github:error:/);
console.log('Worker routing and missing-state checks passed.');
JS
```

A legacy 302 means the old Worker is still serving. A new-login 500 suggests a missing client ID. Check the active version, account and binding names. These checks do not verify the client secret or repository access.

## 5. Verify the editor and retire legacy access

1. Deploy the updated Astro site through its normal reviewed PR workflow. The Worker deployment alone does not update the site.
2. Hard-refresh [the editor](https://joshrnoll.com/admin/), sign in and create a disposable note. Stop if you see the old public-save warning. Choose **Save privately**.
3. Open **More → Open private PR**. Verify the PR belongs to [website-drafts](https://github.com/joshrnoll/website-drafts/pulls) and no corresponding public branch or PR appeared. Reload, sign in again and reopen the note. Choose **Publish** and cancel at the file list. Confirming makes files public immediately.
4. Close the private test PR without merging. After the new flow works, revoke the old CMS OAuth grant under [Authorized OAuth Apps](https://github.com/settings/applications) and delete only GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET from the personal Worker. Keep both GITHUB_APP_* secrets. Existing public drafts and history require separate migration.

## Recovery

Prefer correcting the new bindings while legacy sign-in stays blocked. If login fails after the GitHub redirect, verify the callback, client secret, allowed origin and installation selection. Replacing an incorrect secret requires entering a fresh value and deploying.

If restoring the old editor is essential, use **Deployments → ⋯ → Rollback** on the recorded pre-change version and restore the matching site release. This can re-enable public saves. Keep unpublished work out of the old editor. After legacy credential retirement, rollback alone may no longer restore access. See [Cloudflare rollback limitations](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
