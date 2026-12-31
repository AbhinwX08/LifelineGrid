import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_RE = /^(?:application\/json|text\/|application\/javascript|image\/svg\+xml)/i;

/**
 * Lightweight zero-dependency Brotli/Gzip middleware using Node's built-in `zlib`.
 * Strictly limited to public, non-SSE GET responses (prevents BREACH attacks on
 * authenticated/cookie-sensitive endpoints and never buffers event streams).
 */
export function publicCompressionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.method !== 'GET') {
    next();
    return;
  }

  const accept = String(req.headers['accept-encoding'] ?? '');
  const encoding: 'br' | 'gzip' | null = /\bbr\b/i.test(accept)
    ? 'br'
    : /\bgzip\b/i.test(accept)
      ? 'gzip'
      : null;

  if (!encoding) {
    res.vary('Accept-Encoding');
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    res.vary('Accept-Encoding');
    const ctype = String(res.getHeader('content-type') || 'application/json; charset=utf-8');
    if (res.getHeader('content-encoding') || !COMPRESSIBLE_RE.test(ctype)) {
      return origJson(body);
    }

    const raw = Buffer.from(JSON.stringify(body), 'utf8');
    if (raw.byteLength < MIN_COMPRESS_BYTES) {
      return origJson(body);
    }

    const compressed =
      encoding === 'br'
        ? zlib.brotliCompressSync(raw, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.gzipSync(raw, { level: 6 });

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Length', String(compressed.byteLength));
    res.end(compressed);
    return res;
  }) as Response['json'];

  next();
}
