/**
 * The few files the server reads as it runs, put in the bundle by build.ts (`virtual:files`); anything else isn't there.
 * What it writes (pictures of a player's kits) is dropped.
 */
import files from "virtual:files";
import { Buffer } from "buffer";
const clean = (p: any) => String(p instanceof URL ? p.pathname : p).replace(/^file:\/\//, "").replace(/^\/+/, "").replace(/^\.\//, "");
const missing = (p: any) => Object.assign(new Error(`ENOENT: no such file, '${clean(p)}'`), { code: "ENOENT" });
const get = (p: any): string | undefined => (files as Record<string, string>)[clean(p)];
export const existsSync = (p: any) => get(p) !== undefined;
export const readFileSync = (p: any, o?: any): any => { const f = get(p); if (f === undefined) throw missing(p); return o ? f : Buffer.from(f); };
export const statSync = (p: any) => { const f = get(p); if (f === undefined) throw missing(p); return { mtimeMs: 1, size: f.length, mtime: new Date(1), isFile: () => true, isDirectory: () => false }; };
export const readdirSync = (p: any): any[] => { throw missing(p); };
export const writeFileSync = () => {};
export const mkdirSync = () => {};
export const rmSync = () => {};
export const unlinkSync = () => {};
export const copyFileSync = () => {};
export const renameSync = () => {};
export const realpathSync = (p: any) => p;
export const globSync = () => [];
export const createReadStream = (p: any): any => { throw missing(p); };
export const createWriteStream = (p: any): any => { throw missing(p); };
export const readFile = async (p: any, o?: any) => readFileSync(p, o);
export const stat = async (p: any) => statSync(p);
export const readdir = async (p: any) => readdirSync(p);
export const writeFile = async () => {};
export const unlink = async () => {};
export const mkdir = async () => {};
export const access = async (p: any) => { if (get(p) === undefined) throw missing(p); };
export const promises = { readFile, stat, readdir, writeFile, unlink, mkdir, access };
export default { existsSync, readFileSync, statSync, readdirSync, writeFileSync, mkdirSync, rmSync, unlinkSync, copyFileSync, renameSync, realpathSync, globSync, createReadStream, createWriteStream, promises };
