# CMS GitHub App sign-in

The Worker keeps the GitHub App client secret outside the browser. GET /auth starts GitHub authorization with a one-time state cookie and no OAuth App scopes. GET /callback checks state, exchanges the code and hands a GitHub App user token to the allowed editor window via postMessage. Refresh tokens are discarded.

See [CMS setup](../docs/cms-setup.md) for permissions, secrets and rollout. Keep ALLOWED_ORIGINS limited to trusted editor origins. Never commit .dev.vars or credentials.

Run npm test in this directory with Node 22. The tests stub GitHub and require no credentials.
