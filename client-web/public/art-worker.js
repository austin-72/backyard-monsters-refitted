/*
 * Inferno-only (22 December): the start's art unpacked in a background thread (a Web Worker) while it is still coming
 * in: some 460 pictures out of art.bin (tools/build.ts), and the colour and the transparency of the library's JPEGs put
 * together pixel by pixel. On the page's own thread, once all of it was in, that was a second or two of a phone's start.
 * The pictures are the same: the browser's own decoder and the sums of src/flash/display/library.ts (loadBitmaps).
 *
 * The loader page (index.html) starts it with the download and hands on each piece as it comes ({ chunk }, then
 * { end: true }); the answers ({ pictures: [[path, ImageBitmap], ...] }, then { done: true }, or { failed }) are for
 * src/player/preload.ts. Anything going wrong here is { failed }: the page unpacks the art itself then.
 */
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" };
/** Embedded pictures of this size and over are left packed: preload.ts keeps those as they are (packedImage). */
const BIG = 40000;

let buf = new Uint8Array(1 << 20), got = 0, ended = false, wake = [];
const until = async (n) => {
  while (got < n) {
    if (ended) throw new Error("the art ends early");
    await new Promise((r) => wake.push(r));
  }
};
const woken = () => { const w = wake; wake = []; for (const r of w) r(); };

const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1) : null;
const ctx = canvas && canvas.getContext("2d", { willReadFrequently: true });

/** A JPEG's colour with its transparency from another picture (its colour is multiplied by it). */
function together(img, a) {
  const w = (canvas.width = img.width), h = (canvas.height = img.height);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(a, 0, 0);
  const alpha = ctx.getImageData(0, 0, w, h).data;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, w, h), d8 = px.data;
  for (let i = 0; i < d8.length; i += 4) {
    const al = alpha[i];
    if (al > 0 && al < 255) {
      d8[i] = Math.min(255, (d8[i] * 255) / al);
      d8[i + 1] = Math.min(255, (d8[i + 1] * 255) / al);
      d8[i + 2] = Math.min(255, (d8[i + 2] * 255) / al);
    }
    d8[i + 3] = al;
  }
  ctx.putImageData(px, 0, 0);
  img.close();
  a.close();
  return canvas.transferToImageBitmap();
}

async function unpack() {
  if (!ctx) throw new Error("no canvas in a worker");
  await until(4);
  const len = new DataView(buf.buffer).getUint32(0, true);
  await until(4 + len);
  const { files, pairs } = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + len)));
  const data = 4 + len;
  const read = async (path) => {
    const [off, n] = files[path];
    await until(data + off + n);
    return createImageBitmap(new Blob([buf.slice(data + off, data + off + n)], { type: TYPES[path.split(".").pop().toLowerCase()] || "" }));
  };
  const alphas = new Set(Object.values(pairs));
  const jobs = Object.keys(files).filter((p) => /\.(png|jpe?g|gif)$/i.test(p) && !alphas.has(p) && (p.startsWith("swf/") || files[p][1] < BIG)).sort((a, b) => files[a][0] - files[b][0]);
  let batch = [], done = 0, next = 0;
  const send = () => { if (batch.length) postMessage({ pictures: batch, share: done / jobs.length }, batch.map((b) => b[1])); batch = []; };
  // (some at a time: the browser unpacks them on threads of its own)
  const lane = async () => {
    while (next < jobs.length) {
      const path = jobs[next++];
      const img = pairs[path] ? together(...(await Promise.all([read(path), read(pairs[path])]))) : await read(path);
      done++;
      batch.push([path, img]);
      if (batch.length >= 40) send();
    }
  };
  await Promise.all(Array.from({ length: 12 }, lane));
  send();
  postMessage({ done: true });
}

onmessage = (ev) => {
  const m = ev.data;
  if (m.chunk) {
    if (got + m.chunk.length > buf.length) {
      const more = new Uint8Array(Math.max(buf.length * 2, got + m.chunk.length));
      more.set(buf.subarray(0, got));
      buf = more;
    }
    buf.set(m.chunk, got);
    got += m.chunk.length;
  }
  if (m.end) ended = true;
  woken();
};
unpack().catch((e) => postMessage({ failed: String(e) }));
