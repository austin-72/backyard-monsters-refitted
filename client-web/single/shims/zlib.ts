/** Node's zlib as the server uses it. Nothing is sent anywhere here, so brotli (only ever for sending) isn't done. */
import { gzipSync as gz, gunzipSync as gunz, zlibSync, unzlibSync, inflateSync as inf, deflateSync as def } from "fflate";
import { Buffer } from "buffer";
const b = (v: any): Uint8Array => (typeof v === "string" ? new TextEncoder().encode(v) : v);
export const gzipSync = (v: any, o?: any) => Buffer.from(gz(b(v), { level: Math.min(6, o?.level ?? 4) as never }));
export const gunzipSync = (v: any) => Buffer.from(gunz(b(v)));
export const deflateSync = (v: any) => Buffer.from(zlibSync(b(v)));
export const inflateSync = (v: any) => Buffer.from(unzlibSync(b(v)));
export const inflateRawSync = (v: any) => Buffer.from(inf(b(v)));
export const deflateRawSync = (v: any) => Buffer.from(def(b(v)));
export const brotliCompressSync = (v: any) => Buffer.from(b(v));
const later = (fn: (v: any, o?: any) => any) => (v: any, o: any, cb?: any) => {
  const done = typeof o === "function" ? o : cb;
  try { const r = fn(v, typeof o === "function" ? undefined : o); queueMicrotask(() => done(null, r)); } catch (e) { queueMicrotask(() => done(e)); }
};
export const gzip = later(gzipSync), gunzip = later(gunzipSync), deflate = later(deflateSync), inflate = later(inflateSync), brotliCompress = later(brotliCompressSync);
export const constants = new Proxy({}, { get: () => 0 }) as Record<string, number>;
export default { gzipSync, gunzipSync, deflateSync, inflateSync, inflateRawSync, deflateRawSync, brotliCompressSync, gzip, gunzip, deflate, inflate, brotliCompress, constants };
