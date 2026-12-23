/** Node's crypto as the server uses it (hashes, random numbers), small and synchronous. */
import { sha1, md5 } from "@noble/hashes/legacy.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { hmac } from "@noble/hashes/hmac.js";
import { Buffer } from "buffer";

const kinds: Record<string, any> = { sha1, sha256, sha512, md5 };
const bytes = (v: any): Uint8Array => (typeof v === "string" ? new TextEncoder().encode(v) : v instanceof Uint8Array ? v : new Uint8Array(v));
const wrap = (h: any) => ({
  update(v: any, enc?: any) { h.update(enc && enc !== "utf8" && typeof v === "string" ? Buffer.from(v, enc) : bytes(v)); return this; },
  digest(enc?: any) { const b = Buffer.from(h.digest()); return enc ? b.toString(enc) : b; },
});
const kind = (name: string) => { const k = kinds[name.toLowerCase().replace("-", "")]; if (!k) throw new Error(`No ${name} in single player`); return k; };
export const createHash = (name: string) => wrap(kind(name).create());
export const createHmac = (name: string, key: any) => wrap(hmac.create(kind(name), bytes(key)));
export const randomBytes = (n: number, cb?: (e: null, b: Buffer) => void) => {
  const b = Buffer.alloc(n);
  for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536)));
  if (cb) { setTimeout(() => cb(null, b)); return undefined as never; }
  return b;
};
export const randomInt = (a: number, b?: number) => {
  const lo = b === undefined ? 0 : a, span = (b === undefined ? a : b) - lo;
  const v = new Uint32Array(2), max = 2 ** 53 - (2 ** 53 % span);
  for (;;) { crypto.getRandomValues(v); const n = (v[0] & 0x1fffff) * 2 ** 32 + v[1]; if (n < max) return lo + (n % span); }
};
export const randomUUID = () => (crypto.randomUUID ? crypto.randomUUID() : [...randomBytes(16)].map((x, i) => (i === 6 ? (x & 15) | 64 : i === 8 ? (x & 63) | 128 : x).toString(16).padStart(2, "0") + ([3, 5, 7, 9].includes(i) ? "-" : "")).join(""));
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
export const webcrypto = crypto;
export const getRandomValues = (a: any) => crypto.getRandomValues(a);
export default { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual, webcrypto, getRandomValues };
