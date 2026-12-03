import { IOBuild } from "./IOBuild";

/** The build's secret, put into the bundle by tools/build.ts (masked with the build stamp; "" in a build without one). */
declare const __IO_CLIENT_KEY__: string;

/**
 * Inferno-only (3 December): the game's proof, at sign-in, that it is a build this server published
 * (server/src/services/anticheat/clientChecks.ts). Every release build carries a secret of its own (tools/build.ts
 * writes it into the bundle and into server/client-keys/<build>.key, never into the sources); the server gives the
 * game a one-time code at /init, and the sign-in sends HMAC-SHA256(secret, "<code>:<build>"). The server only
 * reports a missing or wrong one (the admin panel's Reports tab): nothing is refused.
 *
 * SHA-256 and HMAC are done here rather than with the browser's crypto.subtle, which is asynchronous and only
 * there on https pages.
 */
export class IoClientSign {
    private static key(): number[] {
        let masked: string = typeof __IO_CLIENT_KEY__ === "string" ? __IO_CLIENT_KEY__ : "";
        if (!/^[0-9a-f]+$/.test(masked) || masked.length % 2) {
            return [];
        }
        let mask: string = String(IOBuild.stamp);
        let out: number[] = [];
        for (let i: number = 0; i < masked.length / 2; i++) {
            out.push(parseInt(masked.substr(i * 2, 2), 16) ^ ((mask.charCodeAt(i % mask.length) * 31 + i * 7) & 255));
        }
        return out;
    }

    /** "" when this build has no secret (a development build). */
    public static sign(nonce: string): string {
        let key: number[] = IoClientSign.key();
        if (!key.length) {
            return "";
        }
        return IoClientSign.hex(IoClientSign.hmac(key, IoClientSign.utf8(nonce + ":" + IOBuild.stamp)));
    }

    private static utf8(s: string): number[] {
        let out: number[] = [];
        let bytes: Uint8Array = new TextEncoder().encode(s);
        for (let i: number = 0; i < bytes.length; i++) {
            out.push(bytes[i]);
        }
        return out;
    }

    private static hex(b: number[]): string {
        let s: string = "";
        for (let i: number = 0; i < b.length; i++) {
            s += (b[i] < 16 ? "0" : "") + b[i].toString(16);
        }
        return s;
    }

    private static hmac(key: number[], msg: number[]): number[] {
        if (key.length > 64) {
            key = IoClientSign.sha256(key);
        }
        let ipad: number[] = [];
        let opad: number[] = [];
        for (let i: number = 0; i < 64; i++) {
            let k: number = i < key.length ? key[i] : 0;
            ipad.push(k ^ 0x36);
            opad.push(k ^ 0x5c);
        }
        return IoClientSign.sha256(opad.concat(IoClientSign.sha256(ipad.concat(msg))));
    }

    private static readonly K: number[] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
        0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
        0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
        0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];

    private static sha256(data: number[]): number[] {
        let h: number[] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        let bytes: number[] = data.slice();
        let bitLen: number = data.length * 8;
        bytes.push(0x80);
        while (bytes.length % 64 != 56) {
            bytes.push(0);
        }
        let hi: number = Math.floor(bitLen / 0x100000000);
        let lo: number = bitLen >>> 0;
        bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
        let w: number[] = new Array(64);
        let rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
        for (let off: number = 0; off < bytes.length; off += 64) {
            for (let i: number = 0; i < 16; i++) {
                w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) | 0;
            }
            for (let i: number = 16; i < 64; i++) {
                let s0: number = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
                let s1: number = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
            }
            let a: number = h[0], b: number = h[1], c: number = h[2], d: number = h[3], e: number = h[4], f: number = h[5], g: number = h[6], hh: number = h[7];
            for (let i: number = 0; i < 64; i++) {
                let S1: number = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
                let ch: number = (e & f) ^ (~e & g);
                let t1: number = (hh + S1 + ch + IoClientSign.K[i] + w[i]) | 0;
                let S0: number = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
                let maj: number = (a & b) ^ (a & c) ^ (b & c);
                let t2: number = (S0 + maj) | 0;
                hh = g;
                g = f;
                f = e;
                e = (d + t1) | 0;
                d = c;
                c = b;
                b = a;
                a = (t1 + t2) | 0;
            }
            h[0] = (h[0] + a) | 0;
            h[1] = (h[1] + b) | 0;
            h[2] = (h[2] + c) | 0;
            h[3] = (h[3] + d) | 0;
            h[4] = (h[4] + e) | 0;
            h[5] = (h[5] + f) | 0;
            h[6] = (h[6] + g) | 0;
            h[7] = (h[7] + hh) | 0;
        }
        let out: number[] = [];
        for (let i: number = 0; i < 8; i++) {
            out.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
        }
        return out;
    }
}
