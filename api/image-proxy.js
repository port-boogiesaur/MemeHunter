export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end('Method not allowed');
  const rawUrl = String(req.query?.url || '').trim();
  if (!/^https?:\/\//i.test(rawUrl)) return res.status(400).end('Invalid url');

  try {
    const upstream = await fetch(rawUrl, {
      headers: { 'User-Agent': 'MemeHunter-Studio/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) return res.status(upstream.status).end('Upstream error');
    const ctype = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!ctype.startsWith('image/')) {
      return res.status(415).end('Only image/* allowed');
    }
    const len = Number(upstream.headers.get('content-length') || 0);
    if (len > 4 * 1024 * 1024) {
      return res.status(413).end('Image too large');
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) {
      return res.status(413).end('Image too large');
    }
    res.setHeader('Content-Type', ctype);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(200).send(buf);
  } catch {
    return res.status(502).end('Proxy fetch failed');
  }
}
