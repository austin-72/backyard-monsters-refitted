/**
 * The site as Cloudflare Pages serves it: dist-pages/ (README.md). Made from the built game (dist/, RELEASE=1), single
 * player (dist-single/) and the server's own public files.
 *   npx tsx pages/build.ts          then: npx wrangler pages deploy dist-pages --project-name inferno-mr2
 * IO_API: the server's address (default https://infernoapi.maproom2.com/); IO_SITE: the site's (canonical links).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pub = resolve(root, "../server/public");
const out = resolve(root, "dist-pages");
const end = (u: string) => (u.endsWith("/") ? u : `${u}/`);
const API = end(process.env.IO_API || "https://infernoapi.maproom2.com/");
const SITE = end(process.env.IO_SITE || "https://inferno.maproom2.com/");
const need = (f: string) => { if (!existsSync(f)) { console.error(`${f} isn't there: build it first`); process.exit(1); } };
need(join(root, "dist/version.json"));
need(join(root, "dist-single/worker.js"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/** Never on the site: players' own kits, backups, old pictures, databases, compressed copies (Pages makes its own), source maps. */
const LEFT_OUT = /(^|\/)(kits\/player|archived)(\/|$)|\.inferno-kits\.|\.(br|gz|map|rdb|dump|log|env|key)$|(^|\/)\./i;
let files = 0, bytes = 0;
const copy = (from: string, to: string, rel = "") => {
  for (const e of readdirSync(from, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (LEFT_OUT.test(r)) continue;
    const a = join(from, e.name), b = join(to, e.name);
    if (e.isDirectory()) { copy(a, b, r); continue; }
    const size = statSync(a).size;
    if (size > 25 * 1024 * 1024) { console.error(`${r} is over Cloudflare Pages' 25 MB`); process.exit(1); }
    mkdirSync(to, { recursive: true });
    cpSync(a, b);
    files++; bytes += size;
  }
};
for (const d of ["assets", "gamestage", "docs"]) copy(join(pub, d), join(out, d));
copy(join(root, "dist"), join(out, "web"));
mkdirSync(join(out, "web/single"), { recursive: true });
for (const f of ["worker.js", "pglite.wasm", "pglite.data", "initdb.wasm"]) { cpSync(join(root, "dist-single", f), join(out, "web/single", f)); files++; bytes += statSync(join(root, "dist-single", f)).size; }

// The game's page: told where its server is (src/player/site.ts), its own address filled in.
const mark = `<script>window.__ioSite=${JSON.stringify({ api: API, single: "single/" })}</script>\n  <link rel="preconnect" href="${API.slice(0, -1)}" crossorigin="use-credentials">`;
const html = readFileSync(join(root, "dist/index.html"), "utf8").split("__SITE_URL__").join(SITE);
if (!html.includes("<head>")) throw new Error("dist/index.html has no <head>");
writeFileSync(join(out, "web/index.html"), html.replace("<head>", `<head>\n  ${mark}`));
writeFileSync(join(out, "index.html"), html.replace("<head>", `<head>\n  <base href="/web/">\n  ${mark}`));
writeFileSync(join(out, "404.html"), `<!doctype html><meta charset="utf-8"><title>Not here</title><body style="background:#0d0403;color:#f2dcc8;font:16px system-ui;text-align:center;padding:20vh 16px">There's nothing at this address. <a style="color:#ffb03a" href="/">Play Inferno Map Room 2</a>`);
const day = new Date().toISOString().slice(0, 10);
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE}sitemap.xml\n`);
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}</loc><lastmod>${day}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>\n</urlset>\n`);

// How long each kind of file is kept (server/src/middleware/corsCacheControlSetup.ts's rules, as far as a path can say:
// the game asks for its pictures by their contents' hash, so a changed one is another address)
writeFileSync(join(out, "_headers"), `/
  Cache-Control: no-cache
/web/
  Cache-Control: no-cache
/web/version.json
  Cache-Control: no-store
/web/sw.js
  Cache-Control: no-cache
/web/game.*
  Cache-Control: public, max-age=31536000, immutable
/web/art.bin
  Cache-Control: public, max-age=31536000, immutable
/web/later.bin
  Cache-Control: public, max-age=31536000, immutable
/web/art-worker.js
  Cache-Control: public, max-age=31536000, immutable
/web/swf/*
  Cache-Control: public, max-age=31536000, immutable
/web/embed/*
  Cache-Control: public, max-age=31536000, immutable
/web/fonts/*
  Cache-Control: public, max-age=604800
/web/single/*
  Cache-Control: public, max-age=604800
/assets/*
  Cache-Control: public, max-age=604800
  Access-Control-Allow-Origin: *
/gamestage/*
  Cache-Control: no-cache
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`);
// The server's old addresses at the site's name (worker.js); no more than the 100 rules Pages takes.
const routes = [...new Set([...readFileSync(resolve(root, "../server/src/app.routes.ts"), "utf8").matchAll(/^router\.(?:get|post|use)\("\/([a-z0-9-]+)/gm)].map((m) => m[1]))].sort();
writeFileSync(join(out, "_routes.json"), JSON.stringify({ version: 1, include: routes.flatMap((r) => [`/${r}`, `/${r}/*`]), exclude: [] }, null, 1));
if (routes.length * 2 > 100) { console.error(`${routes.length * 2} routes: more than Pages takes`); process.exit(1); }
writeFileSync(join(out, "_worker.js"), readFileSync(join(root, "pages/worker.js"), "utf8").replace("__IO_API__", API));
console.log(`dist-pages/: ${files} files, ${(bytes / 1e6).toFixed(0)} MB, build ${JSON.parse(readFileSync(join(root, "dist/version.json"), "utf8")).build}; the server at ${API}`);
if (files > 19500) { console.error("more files than Cloudflare Pages takes (20,000)"); process.exit(1); }
