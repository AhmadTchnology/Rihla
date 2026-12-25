// Proxies /api/* from the Netlify site to the Rihla API running on Coolify, so the browser only ever talks to
// one origin. That keeps the auth cookie first-party (works in Safari/Firefox tracking protection), removes
// CORS, and lets the API see the real visitor IP.
//
// Required Netlify environment variables:
//   API_ORIGIN        e.g. https://api.yourdomain.com   (the Coolify URL of the server, no trailing slash)
//   API_PROXY_SECRET  the same random string you set as API_PROXY_SECRET on the server

declare const Netlify: { env: { get(key: string): string | undefined } };

// Drop accept-encoding as well: we strip content-encoding from the response, so the upstream must not compress it.
const STRIP_FROM_REQUEST = ['host', 'accept-encoding', 'x-rihla-client-ip', 'x-rihla-proxy-secret', 'x-forwarded-host', 'x-forwarded-for'];
const STRIP_FROM_RESPONSE = ['content-encoding', 'content-length', 'transfer-encoding', 'connection'];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async (request: Request, context: { ip: string }): Promise<Response> => {
  const origin = Netlify.env.get('API_ORIGIN')?.replace(/\/+$/, '');
  if (!origin) return json(503, { error: 'The API is not configured (API_ORIGIN is missing)', code: 'API_NOT_CONFIGURED' });

  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const h of STRIP_FROM_REQUEST) headers.delete(h); // never trust client-supplied copies of these
  headers.set('x-rihla-client-ip', context.ip);
  const secret = Netlify.env.get('API_PROXY_SECRET');
  if (secret) headers.set('x-rihla-proxy-secret', secret);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    const upstream = await fetch(`${origin}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(28_000),
    });
    const out = new Headers(upstream.headers);
    for (const h of STRIP_FROM_RESPONSE) out.delete(h);
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
  } catch {
    return json(502, { error: 'The booking service is temporarily unreachable. Please try again.', code: 'API_UNREACHABLE' });
  }
};

export const config = { path: '/api/*' };
