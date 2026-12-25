import { afterEach, expect, it, vi } from 'vitest';
import { login } from './cms-login';

const worker = new URL('https://worker.example');
const hello = 'authorizing:github';
const success = 'authorization:github:success:{"provider":"github","token":"ghu_fixture"}';

function browser() {
  vi.useFakeTimers();
  const popup = { postMessage: vi.fn(), close: vi.fn(), closed: false };
  const page = Object.assign(new EventTarget(), {
    open: vi.fn((_url: URL, _target: string): typeof popup | null => popup),
  });
  vi.stubGlobal('window', Object.assign(page, { top: page }));
  function send(data: unknown, origin = worker.origin, source = popup) {
    page.dispatchEvent(Object.assign(new Event('message'), { data, origin, source }));
  }
  return { popup, page, send };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('exchanges messages only with the opened Worker popup and only after its handshake', async () => {
  const { page, popup, send } = browser();
  const result = login(worker);
  const [url, target] = page.open.mock.calls[0];
  expect(String(url)).toBe('https://worker.example/auth?provider=github');
  expect(target).toBe('_blank');
  send(success);
  send(hello, worker.origin + '.invalid');
  send(hello, worker.origin, { ...popup });
  expect(popup.postMessage).not.toHaveBeenCalled();
  send(hello);
  expect(popup.postMessage).toHaveBeenCalledWith(hello, worker.origin);
  send(success.replace('ghu_fixture', 'wrong'), worker.origin + '.invalid');
  send(success.replace('ghu_fixture', 'wrong'), worker.origin, { ...popup });
  send(success);
  await expect(result).resolves.toBe('ghu_fixture');
  send(hello);
  expect(popup.postMessage).toHaveBeenCalledTimes(1);
  expect(popup.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  'error:{"message":"untrusted"}',
  'success:untrusted',
  'success:{"provider":"github","token":"gho_legacy"}',
  'success:{"provider":"other","token":"untrusted"}',
  'success:{"provider":"github","token":"untrusted\\n"}',
  'success:{"provider":"github","token":null}',
])('rejects %s without echoing payloads', async (response) => {
  const { popup, send } = browser();
  const result = login(worker);
  send(hello);
  send('authorization:github:' + response);
  await expect(result).rejects.toThrow(/^GitHub sign-in failed\. Please try again\.$/);
  expect(popup.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('reports a blocked popup without starting a timer', async () => {
  const { page } = browser();
  page.open.mockReturnValue(null);
  await expect(login(worker)).rejects.toThrow(/pop-ups/);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['closed', 'expired', 'pagehide'])('cleans up a %s sign-in', async (reason) => {
  const { page, popup, send } = browser();
  const result = login(worker);
  if (reason === 'pagehide') page.dispatchEvent(new Event('pagehide'));
  popup.closed = reason === 'closed';
  vi.advanceTimersByTime(reason === 'expired' ? 600_000 : 1_000);
  await expect(result).rejects.toThrow(/sign-in/);
  send(hello);
  expect(popup.postMessage).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('refuses insecure exchanges before opening a window', async () => {
  const { page } = browser();
  await expect(login(new URL('http://worker.example'))).rejects.toThrow(/HTTPS/);
  expect(page.open).not.toHaveBeenCalled();
});

it('requires a top-level sign-in', async () => {
  const { page } = browser();
  Object.assign(page, { top: {} });
  await expect(login(worker)).rejects.toThrow(/own tab/);
  expect(page.open).not.toHaveBeenCalled();
});
