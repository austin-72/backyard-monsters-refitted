/**
 * Bundles the client into dist/: game.js (src/, the game's TypeScript), index.html and public/ (the art: swf/ holds
 * the game's original library, embed/ the pictures and sounds its classes embed).
 *
 * RELEASE=1 (publish-web) builds what players get, made to load fast: the bundle minified (names kept, so error
 * reports still name the functions), the art's ~570 files also packed into two (art.bin, what a yard needs, and
 * later.bin, read by the player in one request each), and every text file compressed ahead (.br, .gz: the server sends those to browsers that take them).
 * MINIFY=1 / COMPRESS=1 / PACK=1 turn on one of these alone. The game is the same either way.
 */
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { brotliCompressSync, gzipSync, constants as zlib } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fullPath, shortPath } from "../src/flash/_paths";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const release = process.env.RELEASE === "1";
const minify = release || process.env.MINIFY === "1";
const compress = release || process.env.COMPRESS === "1";
const pack = release || process.env.PACK === "1";
const out = resolve(root, "dist");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The embedded files' list (public/embed/manifest.json), which the player loads before any game code runs: every
// picture and sound in public/embed/_assets, sorted. A class embeds one with as3.embed(this, { source: "/_assets/..." }).
{
  const embedDir = resolve(root, "public/embed");
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]));
  const files = existsSync(resolve(embedDir, "_assets")) ? walk(resolve(embedDir, "_assets")) : [];
  const list = files
    .map((f) => "/" + f.slice(embedDir.length + 1).split(/[\\/]/).join("/"))
    .filter((f) => /\.(png|jpe?g|gif|mp3)$/i.test(f))
    .sort();
  const manifest = JSON.stringify(list);
  const file = resolve(embedDir, "manifest.json");
  if (!existsSync(file) || readFileSync(file, "utf8") !== manifest) writeFileSync(file, manifest);
}

// Inferno-only (3 December): the build's secret (src/game/IoClientSign.ts, server/src/services/anticheat/clientChecks.ts).
// A release build gets one of its own, kept in server/client-keys/<stamp>.key (the server reads it; it never goes to
// GitHub: publish-web leaves the folder out, .gitignore too). Built again with the same stamp, it keeps the same one
// (the published game and the server must agree). A development build (watch-web) uses the published build's
// secret when it has the same stamp, so it signs like the published game; otherwise none. CLIENT_KEY=1 makes one
// for a non-release build (the tests).
const buildStamp = /IOBUILD:(\d+):/.exec(existsSync(resolve(root, "src/game/IOBuild.ts")) ? readFileSync(resolve(root, "src/game/IOBuild.ts"), "utf8") : "")?.[1] ?? "";
let clientKey = "";
{
  const keyDir = resolve(root, "../server/client-keys");
  const keyFile = resolve(keyDir, `${buildStamp}.key`);
  const have = buildStamp && existsSync(keyFile) ? readFileSync(keyFile, "utf8").trim() : "";
  if (/^[0-9a-f]{64}$/.test(have)) clientKey = have;
  else if (buildStamp && (release || process.env.CLIENT_KEY === "1") && existsSync(resolve(root, "../server"))) {
    clientKey = randomBytes(32).toString("hex");
    mkdirSync(keyDir, { recursive: true });
    writeFileSync(keyFile, clientKey + "\n");
    // (the newest 40 kept: an older build is refused at /init anyway)
    const old = readdirSync(keyDir).filter((f) => /^\d{8,14}\.key$/.test(f)).sort().reverse().slice(40);
    for (const f of old) rmSync(resolve(keyDir, f), { force: true });
  }
}
/** The secret as the bundle carries it: masked with the stamp (IoClientSign.key undoes it), so it isn't plain text. */
const maskedKey = clientKey
  ? Buffer.from(clientKey, "hex").map((b, i) => b ^ ((buildStamp.charCodeAt(i % buildStamp.length) * 31 + i * 7) & 255)).toString("hex")
  : "";

const t0 = Date.now();
await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "esm",
  target: "es2022",
  outfile: resolve(out, "game.js"),
  sourcemap: true,
  minify,
  // (names kept: error reports and the game's own stack traces name the functions)
  keepNames: minify,
  legalComments: "none",
  logLevel: "warning",
  // AS3 allowed duplicate keys in object literals (last one wins, as in JavaScript)
  logOverride: { "duplicate-object-key": "silent" },
  tsconfig: resolve(root, "tsconfig.json"),
  define: {
    __SERVER_URL__: JSON.stringify(process.env.SERVER_URL ?? "https://server.bymrefitted.com/"),
    __CDN_URL__: JSON.stringify(process.env.CDN_URL ?? "https://cdn.bymrefitted.com/"),
    __IO_CLIENT_KEY__: JSON.stringify(maskedKey),
  },
});
cpSync(resolve(root, "public"), out, { recursive: true });
// (22 December) The library's drawings and the fonts' letters written shorter (src/flash/_paths.ts), 240 KB less of what
// is downloaded before the game can start; one that didn't come back exactly stays as it is.
{
  const shorter = (d: string, units: number) => { const s = shortPath(d, units); return fullPath(s, units) === d ? s : d; };
  const rewrite = (file: string, change: (json: any) => void) => {
    if (!existsSync(resolve(out, file))) return;
    const json = JSON.parse(readFileSync(resolve(out, file), "utf8"));
    change(json);
    writeFileSync(resolve(out, file), JSON.stringify(json));
  };
  rewrite("swf/library.json", (lib) => { for (const c of Object.values(lib.chars) as any[]) if (c.type === "shape") for (const p of [...c.fills, ...c.lines]) p.d = shorter(p.d, 20); });
  rewrite("swf/fonts.json", (f) => { for (const font of f.fonts) for (const g of Object.values(font.glyphs) as any[]) if (g[1]) g[1] = shorter(g[1], 1); });
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]));
/** The art the player loads before the game starts: the library's bitmaps and the embedded files (dist paths). */
const artFiles = [
  ...(existsSync(resolve(out, "swf/bitmaps")) ? walk(resolve(out, "swf/bitmaps")) : []),
  ...(existsSync(resolve(out, "embed/_assets")) ? walk(resolve(out, "embed/_assets")) : []),
].map((f) => f.slice(out.length + 1).split(/[\\/]/).join("/")).filter((f) => /\.(png|jpe?g|gif|mp3|wav)$/i.test(f)).sort();

// Cache-proof publishing: index.html never changes, it reads version.json (fetched with a unique
// query) and loads the content-hashed bundle; assets are asked for with the same id. A reload after a release
// therefore always gets the new client, whatever caching the web server applies. The id covers the bundle and
// every file of the art, so the server can let browsers keep all of them for good (a new picture, a new id).
const hash = createHash("sha1");
hash.update(readFileSync(resolve(out, "game.js")));
for (const f of ["swf/fonts.json", "swf/library.json", "embed/manifest.json", ...artFiles]) if (existsSync(resolve(out, f))) { hash.update(f); hash.update(readFileSync(resolve(out, f))); }
const id = hash.digest("hex").slice(0, 12);
const script = `game.${id}.js`;
const js = readFileSync(resolve(out, "game.js"), "utf8").replace(/\/\/# sourceMappingURL=game\.js\.map\s*$/, `//# sourceMappingURL=${script}.map`);
writeFileSync(resolve(out, script), js);
rmSync(resolve(out, "game.js"));
renameSync(resolve(out, "game.js.map"), resolve(out, `${script}.map`));
// the game's own build stamp (src/game/IOBuild.ts, written by npm run stamp), which the server asks clients for
const stamp = /IOBUILD:(\d+):/.exec(existsSync(resolve(root, "src/game/IOBuild.ts")) ? readFileSync(resolve(root, "src/game/IOBuild.ts"), "utf8") : "")?.[1] ?? null;
// The art in one file (art.bin): a 4-byte length, a JSON index { files: {path: [offset, length]}, later, pack, pairs }, then the
// files as they are. The player reads it in one request instead of ~460 (src/player/preload.ts); the files stay next to it.
//
// (22 December) What a yard doesn't need comes later (src/flash/_lateArt.ts): Map Room 2's tiles and the screenshot
// frames in a file of their own (later.bin, the same form), the grounds one file at a time. `later` in art.bin's index has
// their sizes, `pack` which are in later.bin. A picture may only be on these lists when all who make it wait for it: see
// _lateArt.ts (the lava ground, most yards', and the first tiles windows show stay with the start).
const TOGETHER = /^embed\/_assets\/(hellmap\/|265\d_screenshot_border)/;
const BY_ITSELF = /^embed\/_assets\/(hellyard\/|hfo\/|\d+_(isograss[2-7]|isorock\d|isosand[124])_)/;
/** A PNG's or JPEG's width and height, from its header. */
const sizeOf = (b: Buffer): [number, number] | null => {
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; b[0] === 0xff && b[1] === 0xd8 && i + 9 < b.length; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i] !== 0xff) return null;
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  return null;
};
/** Files whose own contents name them (version.json `v`): a build that didn't change one leaves it in the browser's cache. */
const versions: Record<string, string> = {};
const hashOf = (parts: Buffer[]) => { const h = createHash("sha1"); for (const p of parts) h.update(p); return h.digest("hex").slice(0, 12); };
const makePack = (name: string, list: string[], more: object) => {
  const index: Record<string, [number, number]> = {};
  const parts: Buffer[] = [];
  let off = 0;
  for (const f of list) {
    const b = readFileSync(resolve(out, f));
    index[f] = [off, b.length];
    parts.push(b);
    off += b.length;
  }
  const head = Buffer.from(JSON.stringify({ files: index, ...more }), "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length, 0);
  const all = Buffer.concat([len, head, ...parts]);
  writeFileSync(resolve(out, name), all);
  versions[name] = hashOf([all]);
};
let packName: string | null = null;
if (pack && artFiles.length) {
  const later: Record<string, [number, number]> = {}, together: string[] = [];
  for (const f of artFiles) {
    if (!TOGETHER.test(f) && !BY_ITSELF.test(f)) continue;
    const size = sizeOf(readFileSync(resolve(out, f)));
    if (!size) continue; // (a kind of file whose size isn't read here: with the start's)
    later[f.slice("embed".length)] = size;
    if (TOGETHER.test(f)) together.push(f);
  }
  // (the library's JPEGs with their transparency in a picture of its own: put together by art-worker.js)
  const pairs: Record<string, string> = {};
  for (const d of Object.values(JSON.parse(readFileSync(resolve(out, "swf/library.json"), "utf8")).chars) as any[]) if (d.type === "bitmap" && d.alpha) pairs[`swf/${d.file}`] = `swf/${d.alpha}`;
  packName = "art.bin";
  makePack("later.bin", together, {});
  makePack(packName, artFiles.filter((f) => !later[f.slice("embed".length)]), { later, pack: together.map((f) => f.slice("embed".length)), pairs });
}
for (const f of ["swf/fonts.json", "swf/library.json", "embed/manifest.json", "art-worker.js"]) if (existsSync(resolve(out, f))) versions[f] = hashOf([readFileSync(resolve(out, f))]);
// (one of the art's files asked for by itself: any change to the art is a new address for all of them)
versions.art = hashOf(artFiles.flatMap((f) => [Buffer.from(f), readFileSync(resolve(out, f))]));
writeFileSync(resolve(out, "version.json"), JSON.stringify({ id, script, build: stamp, ...(packName ? { pack: packName } : {}), v: versions }));
cpSync(resolve(root, "index.html"), resolve(out, "index.html"));

// Text files compressed ahead: koa-static sends file.br / file.gz to a browser that takes them.
let packed = 0, before = 0, after = 0;
if (compress) {
  for (const f of walk(out)) {
    if (!/\.(js|json|map|svg|css|webmanifest|txt)$/i.test(f) || /[\\/]version\.json$/.test(f)) continue;
    const b = readFileSync(f);
    if (b.length < 1024) continue;
    const big = f.endsWith(".map");
    const br = brotliCompressSync(b, { params: { [zlib.BROTLI_PARAM_QUALITY]: big ? 6 : 11, [zlib.BROTLI_PARAM_SIZE_HINT]: b.length } });
    writeFileSync(`${f}.br`, br);
    writeFileSync(`${f}.gz`, gzipSync(b, { level: 9 }));
    packed++; before += b.length; after += br.length;
  }
}
const size = (f: string) => (existsSync(resolve(out, f)) ? statSync(resolve(out, f)).size : 0);
console.log(`built dist/ in ${Date.now() - t0}ms: ${script}${stamp ? `, client build ${stamp}` : ""}` +
  (minify ? `, minified (${(size(script) / 1e6).toFixed(1)} MB)` : "") +
  (packName ? `, ${artFiles.length} art files in ${packName} (${(size(packName) / 1e6).toFixed(1)} MB)` : "") +
  (compress ? `, ${packed} files compressed (${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB with brotli)` : ""));
