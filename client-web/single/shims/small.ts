/** What single player has no use for: mail, limits per address, sockets, password hashing, signed logins, log files. */
import { Buffer } from "buffer";
const pass = async (_: unknown, next: () => Promise<unknown>) => next();
export const RateLimit = { middleware: () => pass, defaultOptions: () => {} };
export const Stores = { Memory: class {} };
export const createTransport = () => ({ sendMail: async () => ({}) });
export class WebSocketServer { on() { return this; } handleUpgrade() {} }
export class WebSocket {}
// bcrypt
export const hash = async (s: string) => `single:${s}`;
export const hashSync = (s: string) => `single:${s}`;
export const compare = async (s: string, h: string) => h === `single:${s}`;
export const compareSync = (s: string, h: string) => h === `single:${s}`;
export const genSalt = async () => "";
// jsonwebtoken: a login good only in this browser's own game
const pack = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
let made = 0;
export const sign = (v: object) => `single.${pack({ ...v, n: ++made, iat: Date.now() })}.x`;
export const verify = (t: string) => JSON.parse(Buffer.from(String(t).split(".")[1], "base64url").toString());
export const decode = verify;
export class JsonWebTokenError extends Error {}
export class TokenExpiredError extends Error {}
export default { RateLimit, createTransport, WebSocketServer, WebSocket, hash, hashSync, compare, compareSync, genSalt, sign, verify, decode, JsonWebTokenError, TokenExpiredError };
