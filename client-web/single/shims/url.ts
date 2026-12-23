/** Node's url: the browser's own, and jspm's for the old parse() and format(). */
import * as old from "../node_modules/@jspm/core/nodelibs/browser/url.js";
const O: any = old;
export const URL = globalThis.URL;
export const URLSearchParams = globalThis.URLSearchParams;
export const parse = O.parse ?? O.default.parse;
export const format = O.format ?? O.default.format;
export const resolve = O.resolve ?? O.default.resolve;
export const fileURLToPath = (u: any) => decodeURIComponent(new globalThis.URL(String(u)).pathname);
export const pathToFileURL = (p: string) => new globalThis.URL(`file://${p.startsWith("/") ? "" : "/"}${p}`);
export default { URL, URLSearchParams, parse, format, resolve, fileURLToPath, pathToFileURL };
