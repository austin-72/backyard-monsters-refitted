/**
 * What runs before the game's classes are set up (main.ts imports this first): the page around the game, and the
 * start of the library's loading (fonts, embedded pictures and sounds), which goes on while the classes are set up.
 */
import { api as siteApi, ready as siteReady } from "./site";
import { renderSettings } from "../flash/_internal";
import { preloadLibrary } from "./preload";
import { createShell } from "./Shell";

// (Inferno-only, QoL #239: the game's code is here and running: the loading page's share for it (index.html's __ioLoad))
export const ioLoad = (stage: string, share: number) => { try { (window as any).__ioLoad?.set?.(stage, share); } catch { /* no loader page (tests) */ } };
ioLoad("code", 1);
// FlashVars come from the page's query string (e.g. ?serverUrl=...&token=...).
export const parameters = Object.fromEntries(new URLSearchParams(location.search));
// The page around the game: resizable game window, top bar, settings (src/player/Shell.ts).
export const shell = createShell(document.getElementById("game")!, parameters);
export const container = shell.container;
// ?gpu=1: GPU-backed canvases (slower for this game in Chrome, see renderSettings)
renderSettings.gpu = parameters.gpu === "1";

/** The game can't start: said where it would have been. */
export function failed(e: unknown): void {
  if (e) console.error(e);
  try { (window as any).__ioLoad?.fail?.(); } catch { /* none */ }
  container.innerHTML = `<div class="bw-load"><div><b>Inferno Map Room 2</b><span>The game failed to start. Please reload the page.</span></div></div>`;
}
// (an error while the classes are set up, before main.ts's own lines: they take this off again)
export const onClassError = () => failed(null);
window.addEventListener("error", onClassError);

/** The game's server decided on (site.ts: Cloudflare Pages' page, single player); the game starts after it. */
export const server = siteReady(parameters);
server.catch(() => {});
export const serverAt = siteApi;

/** The library, on its way. */
export const library = preloadLibrary("./");
library.catch(() => {}); // (told by main.ts, which waits for it)
