/**
 * Cloudflare Pages: the few requests that aren't a file of the site (_routes.json lets only these through; everything
 * else is a file, served without this and without limit).
 *
 * The game asks its server at infernoapi.maproom2.com itself. What still comes here are the server's old addresses at
 * the site's own name: a game opened before the site moved (passed on, so it plays on until it is reloaded), the login
 * cookies carried over (site.ts), programs that read the public API, and links to the server's pages (sent there).
 */
const API = "__IO_API__";
const PAGES = /^\/(guide|rules|faq|shiny|schedule|changes|stats|whats-different|admin)(\/|$)/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const to = new URL(url.pathname + url.search, API);
    if ((request.method === "GET" || request.method === "HEAD") && PAGES.test(url.pathname) && url.pathname !== "/stats/data" && !url.pathname.startsWith("/admin/api/")) return Response.redirect(to.href, 302);
    const headers = new Headers(request.headers);
    headers.delete("host");
    // (the player's own address: Cloudflare gives this worker's to the server otherwise)
    headers.set("X-Io-Site", url.hostname);
    try {
      const answer = await fetch(to, { method: request.method, headers, body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body, redirect: "manual" });
      return new Response(answer.body, answer);
    } catch {
      return new Response(JSON.stringify({ error: "The game server is down right now." }), { status: 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
  },
};
