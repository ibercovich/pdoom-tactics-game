// The only code that runs on the server, and only for the trailer.
//
// Cloudflare's static file service answers a request for part of a file with the whole file (200, not 206),
// and Safari will not play a video served that way. Cloudflare's own advice is to send those paths to a Worker
// that cuts out the bytes asked for: this is that Worker (see `run_worker_first` in wrangler.jsonc).
// The game itself needs no server: on any host that serves byte ranges (most do) this file is not wanted.

let kept = null; // { etag, bytes }: the film, read once per instance instead of once per piece asked for

export default {
  async fetch(request, env) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
    if (request.method !== 'GET' || !range || (!range[1] && !range[2])) {
      // Not asking for a piece: pass it on, and say that pieces can be asked for.
      const res = await env.ASSETS.fetch(request);
      if (!res.ok || !/^video\//.test(res.headers.get('Content-Type') || '')) return res;
      const headers = new Headers(res.headers);
      headers.set('Accept-Ranges', 'bytes');
      return new Response(res.body, { status: res.status, headers });
    }
    const whole = new Headers(request.headers);
    whole.delete('Range');
    whole.delete('If-Range');
    const res = await env.ASSETS.fetch(new Request(request.url, { headers: whole }));
    if (!res.ok) return res;
    const etag = res.headers.get('ETag') || request.url;
    if (!kept || kept.etag !== etag) kept = { etag, bytes: await res.arrayBuffer() };
    else if (res.body) await res.body.cancel();
    const size = kept.bytes.byteLength;
    // "bytes=a-b", "bytes=a-" (from a to the end) or "bytes=-n" (the last n).
    const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (!(from <= to && from < size)) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const headers = new Headers(res.headers);
    headers.set('Content-Range', `bytes ${from}-${to}/${size}`);
    headers.set('Content-Length', String(to - from + 1));
    headers.set('Accept-Ranges', 'bytes');
    return new Response(kept.bytes.slice(from, to + 1), { status: 206, headers });
  },
};
