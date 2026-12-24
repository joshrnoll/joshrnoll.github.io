import { createSession, revisionsApi } from './revisions.js';

const cookie = 'revisions_oauth_state';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/revisions/')) return revisionsApi(request, url, env);
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    if (url.pathname === '/auth') return startAuth(url, env);
    if (url.pathname === '/callback') return finishAuth(request, url, env);
    return new Response('Not found', { status: 404 });
  },
};

async function startAuth(url, env) {
  const provider = url.searchParams.get('provider') ?? 'github';
  if (provider !== 'github') return new Response('Unsupported provider', { status: 400 });
  if (!env.GITHUB_CLIENT_ID) return new Response('GITHUB_CLIENT_ID is not set', { status: 500 });

  const origin = url.searchParams.get('origin');
  if (!parseOrigins(env.ALLOWED_ORIGINS).includes(origin)) {
    return new Response('Origin not allowed', { status: 403 });
  }
  const state = randomHex(16);
  const verifier = randomHex(32);
  const value = [state, encodeURIComponent(origin), verifier].join('|');

  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authorize.searchParams.set('redirect_uri', `${url.origin}/callback`);
  authorize.searchParams.set('scope', 'public_repo');
  authorize.searchParams.set('state', state);
  if (verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    authorize.searchParams.set('code_challenge', challenge);
    authorize.searchParams.set('code_challenge_method', 'S256');
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize.toString(),
      'Set-Cookie': `${cookie}=${value}; Path=/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
      'Cache-Control': 'no-store',
    },
  });
}

async function finishAuth(request, url, env) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const [expected, encodedOrigin, verifier] = (readCookie(request.headers.get('Cookie'), cookie) ?? '').split(
    '|',
  );
  const allowed = parseOrigins(env.ALLOWED_ORIGINS);
  const origins = allowed.filter((origin) => encodeURIComponent(origin) === encodedOrigin);
  const reply = (status, payload) => callbackPage(status, payload, origins);

  if (!state || state !== expected || !origins.length || !verifier) {
    return reply('error', { message: 'OAuth state did not match. Close this window and try again.' });
  }
  if (url.searchParams.has('error') || !code) {
    return reply('error', {
      message: url.searchParams.get('error_description') ?? 'GitHub did not authorize sign-in.',
    });
  }

  let body;
  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'site-cms' },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        code_verifier: verifier,
        redirect_uri: `${url.origin}/callback`,
      }),
    });
    body = await response.json();
  } catch {
    return reply('error', { message: 'Could not reach GitHub to exchange the code.' });
  }

  if (!body.access_token) {
    return reply('error', { message: body.error_description ?? body.error ?? 'GitHub returned no token.' });
  }
  try {
    return reply('success', { session: await createSession(body.access_token, origins[0], env) });
  } catch (error) {
    return reply('error', { message: error.message });
  }
}

function callbackPage(status, payload, allowedOrigins) {
  const channel = 'revisions';
  const handshake = `authorizing:${channel}`;
  const message = `authorization:${channel}:${status}:${JSON.stringify(payload)}`;
  // JSON.stringify output is a valid JS literal. Escaping "<" keeps it from closing the script tag.
  const literal = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Signing in</title></head>
<body>
<p>Finishing sign-in. This window closes on its own.</p>
<script>
(function () {
  var allowed = ${literal(allowedOrigins)};
  var message = ${literal(message)};
  function receive(event) {
    if (event.source !== window.opener || allowed.indexOf(event.origin) === -1) return;
    window.removeEventListener('message', receive);
    window.opener.postMessage(message, event.origin);
  }
  if (!window.opener) {
    document.body.textContent = 'Open this page from the CMS login button.';
    return;
  }
  window.addEventListener('message', receive);
  window.opener.postMessage(${literal(handshake)}, '*');
})();
</script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      // Clear the one-time state cookie.
      'Set-Cookie': `${cookie}=; Path=/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

function parseOrigins(value) {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function readCookie(header, name) {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
