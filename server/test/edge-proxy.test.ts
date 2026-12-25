import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

let upstream: http.Server;
let seen: { url?: string; method?: string; headers?: http.IncomingHttpHeaders; body?: string } = {};
let proxy: (req: Request, ctx: { ip: string }) => Promise<Response>;
const env: Record<string, string> = {};

before(async () => {
  upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen = { url: req.url, method: req.method, headers: req.headers, body };
      res.setHeader('content-type', 'application/json');
      res.setHeader('set-cookie', ['rihla_token=abc; HttpOnly; Path=/', 'other=1; Path=/']);
      res.setHeader('content-encoding', 'identity');
      res.end(JSON.stringify({ ok: true }));
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => upstream.once('listening', r));
  env.API_ORIGIN = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}/`;
  env.API_PROXY_SECRET = 'edge-secret';
  (globalThis as any).Netlify = { env: { get: (k: string) => env[k] } };
  proxy = (await import('../../netlify/edge-functions/api-proxy')).default;
});
after(() => upstream.close());

test('forwards path, query, body and cookies, and signs the real client IP', async () => {
  const res = await proxy(new Request('https://rihla.example/api/auth/login?x=1', {
    method: 'POST', body: JSON.stringify({ a: 1 }),
    headers: { 'content-type': 'application/json', cookie: 'rihla_token=old', 'x-rihla-client-ip': '6.6.6.6', 'x-rihla-proxy-secret': 'guess', 'x-forwarded-for': '7.7.7.7' },
  }), { ip: '203.0.113.9' });
  assert.equal(res.status, 200);
  assert.equal(seen.url, '/api/auth/login?x=1');
  assert.equal(seen.method, 'POST');
  assert.equal(seen.body, '{"a":1}');
  assert.equal(seen.headers?.cookie, 'rihla_token=old');
  assert.equal(seen.headers?.['x-rihla-client-ip'], '203.0.113.9', 'client-supplied IP header is replaced');
  assert.equal(seen.headers?.['x-rihla-proxy-secret'], 'edge-secret', 'client-supplied secret is replaced');
  assert.equal(seen.headers?.['x-forwarded-for'], undefined);
});

test('passes every Set-Cookie header back to the browser', async () => {
  const res = await proxy(new Request('https://rihla.example/api/auth/me'), { ip: '1.1.1.1' });
  assert.equal(res.headers.getSetCookie().length, 2);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(seen.method, 'GET');
  assert.equal(seen.body, '');
});

test('reports a clear error when the API origin is missing or unreachable', async () => {
  const keep = env.API_ORIGIN;
  env.API_ORIGIN = 'http://127.0.0.1:1';
  const down = await proxy(new Request('https://rihla.example/api/health'), { ip: '1.1.1.1' });
  assert.equal(down.status, 502);
  assert.equal((await down.json()).code, 'API_UNREACHABLE');
  delete env.API_ORIGIN;
  const missing = await proxy(new Request('https://rihla.example/api/health'), { ip: '1.1.1.1' });
  assert.equal(missing.status, 503);
  env.API_ORIGIN = keep;
});
