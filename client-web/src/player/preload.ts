/**
 * Loads what the Flash build carried inside the SWF, before any game code runs:
 * embedded fonts and [Embed(source=...)] images and sounds. (AS3 static initialisers may
 * construct embedded BitmapData classes as soon as their module is evaluated.)
 *
 * The loader page (index.html) asks for the data files as soon as it knows the build, while the game's code is
 * still on the way (window.__BYMR_PREFETCH); the art comes in one file (art.bin, tools/build.ts) when the build
 * has it. Whatever of that fails is asked for again file by file, as before. The fonts, the library and the
 * embedded files load side by side: all of it is in before the game starts (main.ts; its classes don't need it).
 *
 * (22 December) The art comes in three parts now (tools/build.ts LATER): art.bin, what a yard needs; later.bin, Map
 * Room 2's tiles, once the yard is up; and the other grounds one by one when a yard or a window shows them
 * (flash/_lateArt.ts). Each file is asked for by its own content's hash (version.json `v`), not the build's id, so
 * a new build leaves the art in the browser's cache: only the changed files are downloaded again.
 */
import { registerEmbeddedFonts } from "flash/text";
import { embeddedImages, packedImage } from "../flash/display/BitmapData";
import { loadLibrary, packedBlob } from "../flash/display/library";
import { embeddedSounds } from "../flash/media/index";
import { lateArt } from "../flash/_lateArt";

/**
 * Adds the file's version so a changed one is fetched fresh after a release (see tools/build.ts): its own hash, the
 * whole art's for one of the art's files, else (an older version.json) the build's id.
 */
export function versioned(url: string): string {
  const hashes = (globalThis as any).__BYMR_V as Record<string, string> | undefined;
  const v = hashes?.[url.replace(/^\.\//, "")] ?? hashes?.art ?? (globalThis as any).__BYMR_VERSION;
  return v ? `${url}${url.includes("?") ? "&" : "?"}v=${v}` : url;
}

/** A file the loader page already asked for (once: a response is read once), else a new request. */
function prefetched(base: string, path: string): Promise<Response> {
  const pre = (globalThis as any).__BYMR_PREFETCH as Record<string, Promise<Response>> | undefined;
  const p = pre?.[path];
  if (pre && p) delete pre[path];
  const fresh = () => fetch(versioned(`${base}${path}`));
  return p ? p.catch(fresh) : fresh();
}

/** An art file (art.bin, later.bin): its files by path ("swf/bitmaps/12.png", "embed/_assets/x.png"). */
export interface ArtPack {
  files: Map<string, Uint8Array>;
  /** the whole file, where its data starts in it, and each file's [offset, length] from there */
  buf: Uint8Array;
  data: number;
  index: Record<string, [number, number]>;
  /** the pictures that come later, with their sizes; `pack`: the ones in later.bin */
  later: Record<string, [number, number]>;
  pack: string[];
}

const STALL_MS = 20000;

/** (Inferno-only, QoL #239) A stage's share (0 to 1) for the loading page's percentage (index.html's __ioLoad). */
function ioLoad(stage: string, share: number): void {
  try { (globalThis as any).__ioLoad?.set?.(stage, share); } catch { /* no loader page (tests) */ }
}

/** Reads a response's body, giving up (null) when nothing arrives for STALL_MS. */
async function readAll(res: Response): Promise<Uint8Array | null> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stalled = new Promise<"stalled">((r) => { timer = setTimeout(() => r("stalled"), STALL_MS); });
    const next = await Promise.race([reader.read(), stalled]);
    clearTimeout(timer);
    if (next === "stalled") { reader.cancel().catch(() => {}); return null; }
    if (next.done) break;
    chunks.push(next.value);
    total += next.value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

async function loadPack(base: string, name: string): Promise<ArtPack | null> {
  for (let tries = 1; tries <= 3; tries++) {
    try {
      const res = tries === 1 ? await prefetched(base, name) : await fetch(versioned(`${base}${name}`));
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      const buf = await readAll(res);
      if (!buf) continue;
      const len = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + len)));
      // (an art file of before 22 December has its files' list alone)
      const index = (head.files ?? head) as Record<string, [number, number]>;
      const data = 4 + len;
      const files = new Map<string, Uint8Array>();
      for (const [path, [off, n]] of Object.entries(index)) files.set(path, buf.subarray(data + off, data + off + n));
      return { files, buf, data, index, later: head.files ? head.later ?? {} : {}, pack: head.files ? head.pack ?? [] : [] };
    } catch (e) {
      if (tries === 3) break;
    }
  }
  return null; // (file by file, as without it)
}

const IMAGE = /\.(png|jpe?g|gif)$/i, SOUND = /\.(mp3|wav)$/i;
/** An embedded picture kept: the big ones as they are, unpacked when drawn (packedImage). */
const keepEmbedded = async (src: string, blob: Blob) => { embeddedImages.set(src, blob.size >= 40000 ? await packedImage(blob) : await createImageBitmap(blob)); };

/**
 * (22 December) The pictures the background thread has unpacked (public/art-worker.js, which the loader page started with
 * the download: window.__BYMR_UNPACK), by path, the library's JPEGs with their transparency put in. Null when there is
 * none, or it failed or said nothing for 8 seconds: they are unpacked here then.
 */
function unpackedInBackground(share: (done: number) => void): Promise<Map<string, ImageBitmap> | null> {
  const u = (globalThis as any).__BYMR_UNPACK as { worker: Worker; got: any[]; on: ((m: any) => void) | null } | undefined;
  if (!u) return Promise.resolve(null);
  delete (globalThis as any).__BYMR_UNPACK;
  return new Promise((resolve) => {
    const out = new Map<string, ImageBitmap>();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const end = (r: Map<string, ImageBitmap> | null) => {
      clearTimeout(quiet);
      u.on = () => {};
      u.worker.terminate();
      if (!r) for (const img of out.values()) img.close();
      resolve(r);
    };
    u.on = (m) => {
      clearTimeout(quiet);
      quiet = setTimeout(() => end(null), 8000);
      if (m.pictures) { for (const [path, img] of m.pictures) out.set(path, img); share(m.share); }
      else if (m.done) end(out);
      else if (m.failed) end(null);
    };
    const had = u.got;
    u.got = [];
    u.on({});
    for (const m of had) u.on?.(m);
  });
}

/** The pictures that come after the start: flash/_lateArt.ts asks for them here. */
function setUpLateArt(base: string, pack: ArtPack): void {
  for (const [src, size] of Object.entries(pack.later) as [string, [number, number]][]) lateArt.sizes.set(src, size);
  for (const src of pack.pack) lateArt.pack.add(src);
  const coming = new Map<string, Promise<void>>();
  const isIn = (src: string) => { lateArt.sizes.delete(src); lateArt.pack.delete(src); };
  /** One picture by itself, asked for up to four times (1, 2 and 4 seconds apart). */
  const one = async (src: string) => {
    for (let tries = 0; ; tries++) {
      try {
        const r = await fetch(versioned(`${base}embed${src}`));
        if (!r.ok) throw new Error(`${src}: HTTP ${r.status}`);
        await keepEmbedded(src, await r.blob());
        break;
      } catch (e) {
        if (tries === 3) { lateArt.lost.set(src, lateArt.sizes.get(src)!); console.error("a picture that didn't come", src, e); break; }
        await new Promise((r) => setTimeout(r, 1000 << tries));
      }
    }
    isIn(src);
  };
  let together: Promise<void> | null = null;
  const later = async () => {
    const all = await loadPack(base, "later.bin");
    await Promise.all([...lateArt.pack].map(async (src) => {
      const bytes = all?.files.get(`embed${src}`);
      if (!bytes) return one(src);
      await keepEmbedded(src, packedBlob(bytes, src)).then(() => isIn(src), () => one(src));
    }));
  };
  lateArt.load = async (paths) => {
    const jobs: Promise<void>[] = [];
    for (const src of paths) {
      if (!lateArt.sizes.has(src)) continue;
      if (lateArt.pack.has(src)) { jobs.push((together ??= later())); continue; }
      let job = coming.get(src);
      if (!job) coming.set(src, (job = one(src).finally(() => coming.delete(src))));
      jobs.push(job);
    }
    await Promise.all(jobs);
  };
}

export async function preloadLibrary(base: string): Promise<void> {
  const packName = (globalThis as any).__BYMR_PACK as string | undefined;
  const packing = packName ? loadPack(base, packName) : Promise.resolve(null);
  const library = prefetched(base, "swf/library.json").then((r) => r.json());
  const [fonts, manifest] = await Promise.all([
    prefetched(base, "swf/fonts.json").then((r) => r.json()),
    prefetched(base, "embed/manifest.json").then((r) => r.json() as Promise<string[]>),
  ]);
  registerEmbeddedFonts(fonts);
  const pack = await packing;
  // (QoL #239: with the art in one file it is in now, and what is left is unpacking it; without, each file that
  // comes in is the art's share)
  if (pack) { ioLoad("art", 1); setUpLateArt(base, pack); }
  const start = manifest.filter((src) => !lateArt.sizes.has(src));
  const lib = await library;
  const files = start.filter((src) => IMAGE.test(src) || SOUND.test(src)).length + 1;
  let filesDone = 0;
  const fileDone = () => { filesDone++; ioLoad(pack ? "lib" : "art", (filesDone / files) * (pack ? 0.95 : 1)); };
  // (22 December: the art's pictures from the background thread that unpacked them; without it, here)
  const unpacked = pack ? await unpackedInBackground((done) => ioLoad("lib", done * 0.9)) : null;
  await Promise.all([
    loadLibrary(base, versioned, pack?.files ?? null, lib, unpacked).then(() => fileDone()),
    Promise.all(start.filter((src) => IMAGE.test(src)).map(async (src) => {
      const done = unpacked?.get(`embed${src}`);
      if (done) { embeddedImages.set(src, done); return; }
      const packed = pack?.files.get(`embed${src}`);
      await keepEmbedded(src, packed ? packedBlob(packed, src) : await (await fetch(versioned(`${base}embed${src}`))).blob());
      fileDone();
    })),
    Promise.all(start.filter((src) => SOUND.test(src)).map(async (src) => {
      const packed = pack?.files.get(`embed${src}`);
      if (packed) { embeddedSounds.set(src, packed.slice().buffer); fileDone(); return; }
      const r = await fetch(versioned(`${base}embed${src}`));
      if (r.ok) embeddedSounds.set(src, await r.arrayBuffer());
      fileDone();
    })),
  ]);
  ioLoad("art", 1);
  ioLoad("lib", 1);
}
