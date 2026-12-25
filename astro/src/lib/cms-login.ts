export async function login(worker: URL): Promise<string> {
  if (worker.protocol !== 'https:') throw new Error('GitHub sign-in requires an HTTPS Worker.');
  if (window.top !== window) throw new Error('Open the editor in its own tab to sign in.');

  const url = new URL('/auth?provider=github', worker);
  const popup = window.open(url, '_blank', 'popup,width=560,height=720');
  if (!popup) throw new Error('Allow pop-ups to sign in with GitHub.');

  let ready = false;
  const controller = new AbortController();
  const { signal } = controller;
  const cancelled = new Error('GitHub sign-in canceled.');
  let closed: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      window.addEventListener('pagehide', () => reject(cancelled), { signal });
      closed = setInterval(() => {
        if (popup.closed) reject(cancelled);
      }, 500);
      // Match the Worker's ten-minute OAuth state cookie.
      timeout = setTimeout(() => reject(new Error('GitHub sign-in expired. Please try again.')), 600_000);
      window.addEventListener(
        'message',
        (event) => {
          if (event.source !== popup || event.origin !== url.origin || typeof event.data !== 'string') return;
          if (event.data === 'authorizing:github') {
            popup.postMessage(event.data, url.origin);
            ready = true;
            return;
          }
          if (!ready || !event.data.startsWith('authorization:github:')) return;
          const prefix = 'authorization:github:success:';
          if (event.data.startsWith(prefix)) {
            try {
              const { provider, token } = JSON.parse(event.data.slice(prefix.length));
              if (
                provider === 'github' &&
                typeof token === 'string' &&
                token.startsWith('ghu_') &&
                /^[!-~]+$/.test(token)
              ) {
                resolve(token);
                return;
              }
            } catch {
              // The callback may contain credentials. Never propagate parser errors or payloads.
            }
          }
          reject(new Error('GitHub sign-in failed. Please try again.'));
        },
        { signal },
      );
    });
  } finally {
    controller.abort();
    clearInterval(closed);
    clearTimeout(timeout);
    popup.close();
  }
}
