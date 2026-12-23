/**
 * (Inferno-only, 22 December) Answers the game will want in a moment, asked for while the art is still coming in or being
 * unpacked: the words of its language, the list of languages, each picture's version. The game asks for them one after
 * the other once it runs, each a trip to the server and back; now they are here already. Only plain files and lists
 * that are the same for everyone, and only this page's first request for each (URLLoader takes it: netHooks.early);
 * whatever is not asked for again, or didn't come, is as it was.
 */
import { SharedObject, netHooks } from "../flash/net/index";

/** The game's language as GLOBAL.LanguageSetup picks it: the address's, the one kept, `browser`'s. */
export function askEarly(parameters: Record<string, string>, apiVersion: string, browser: () => string, api: string | null = null): void {
  try {
    if (parameters.serverUrl && !api) return; // (another server: the game asks it itself)
    // (22 December: the page on Cloudflare Pages: its files are here, the lists at the server: site.ts)
    const server = `${location.origin}/`, lists = api ?? server;
    const early = netHooks.early;
    const ask = (url: string) => {
      const p = fetch(url, { credentials: "same-origin" });
      p.catch(() => {});
      early.set(url, p);
    };
    const kept = SharedObject.getLocal("bymr_data", "/").data.language;
    const language = parameters.language || (kept && kept !== "null" ? String(kept) : browser());
    if (/^[a-z]+$/i.test(language)) ask(`${server}gamestage/assets/${language}.json`);
    if (language !== "english") ask(`${server}gamestage/assets/english.json`); // (fills the gaps: KEYS.ioFillFromEnglish)
    ask(`${lists}api/${apiVersion}/supportedLangs`);
    // (the list as it was last time, out of the browser's cache; a newer one has another address)
    const map = localStorage.getItem("bymr-assetmap");
    if (map && /^[0-9a-z]+$/.test(map)) ask(`${lists}assetmap?v=${map}`);
    // (what wasn't taken after a while is let go)
    setTimeout(() => early.clear(), 60000);
  } catch { /* the game asks itself */ }
}
