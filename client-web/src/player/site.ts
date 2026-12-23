/**
 * Inferno-only (22 December, the user's: "make inferno mr2 run with cloudflare pages and ... infernoapi.maproom2.com to
 * be the backend link. This way when the game server is down we can simply give them a single player version for fun").
 *
 * Which server this page plays on. Three ways:
 *  - handed out by the game server itself: that server, as always (nothing here does anything);
 *  - handed out by Cloudflare Pages (pages/build.ts puts window.__ioSite in the page): the server at `api`, and the
 *    pictures and texts from the page's own address. When that server doesn't answer, the loading page says so and offers
 *    single player;
 *  - single player (?single=1): the game server itself, in a web worker of this page (single/README.md), whose yard is
 *    kept in this browser and goes nowhere else. The game is told of a server at SINGLE, and what it asks there is
 *    handed to the worker.
 *
 * Imported before anything else (boot.ts): storage and fetch must be in place before the game's classes are set up.
 */
import type { Copy } from "../../single/copy";

export const SINGLE = "https://single.player/";
const page = (window as any).__ioSite as { api: string; single?: string } | undefined;
const params = new URLSearchParams(location.search);
// (Pages' own name for the site: a login can't be kept there, so it goes on to the game's address)
if (page && location.hostname === "inferno-mr2.pages.dev") location.replace(`https://inferno.maproom2.com${location.pathname}${location.search}`);
/** The worker's folder, next to the game's files; "" where this site has none. */
const folder = page?.single ?? "";
export const single = !!folder && params.get("single") === "1";
/** The game's server, when it isn't the page's own address (ending in "/"). */
export const api: string | null = single ? SINGLE : page?.api ?? null;

// ------------------------------------------------------------------------------------------------------- the words
const WORDS: Record<string, Record<string, string>> = {
  english: {
    down: "The game server is down right now.", offer: "You can play single player until it's back. It's a separate game kept in this browser: nothing in it counts online.",
    play: "Play single player", again: "Try again", waiting: "Looking for the server every few seconds...",
    pill: "Single player", kept: "Saved in this browser only", back: "The game server is back!", online: "Play online",
    over: "Start over", sure: "Delete this single player yard and start again?", copyQ: "Start with a copy of your own yard?",
    copyT: "As it was on your last visit (#v1#). Your online yard isn't touched.", copy: "Copy of my yard", fresh: "New yard", load1: "Getting single player ready", load2: "Making your world", failed: "Single player couldn't start in this browser.", none: "That page needs the game server, which is down.",
  },
  french: {
    down: "Le serveur du jeu est hors service pour le moment.", offer: "Tu peux jouer en solo en attendant. C'est une partie à part, gardée dans ce navigateur : rien n'y compte en ligne.",
    play: "Jouer en solo", again: "Réessayer", waiting: "Recherche du serveur toutes les quelques secondes...",
    pill: "Solo", kept: "Enregistré dans ce navigateur seulement", back: "Le serveur du jeu est de retour !", online: "Jouer en ligne",
    over: "Recommencer", sure: "Supprimer cette base solo et recommencer ?", copyQ: "Commencer avec une copie de ta base ?",
    copyT: "Telle qu'à ta dernière visite (#v1#). Ta base en ligne n'est pas touchée.", copy: "Copie de ma base", fresh: "Nouvelle base", load1: "Préparation du mode solo", load2: "Création de ton monde", failed: "Le mode solo n'a pas pu démarrer dans ce navigateur.", none: "Cette page a besoin du serveur du jeu, qui est hors service.",
  },
  german: {
    down: "Der Spielserver ist gerade nicht erreichbar.", offer: "Bis er wieder da ist, kannst du im Einzelspieler spielen. Das ist ein eigenes Spiel in diesem Browser: online zählt nichts davon.",
    play: "Einzelspieler starten", again: "Erneut versuchen", waiting: "Der Server wird alle paar Sekunden gesucht...",
    pill: "Einzelspieler", kept: "Nur in diesem Browser gespeichert", back: "Der Spielserver ist wieder da!", online: "Online spielen",
    over: "Neu anfangen", sure: "Diesen Einzelspieler-Hof löschen und neu anfangen?", copyQ: "Mit einer Kopie deines Hofs anfangen?",
    copyT: "So wie bei deinem letzten Besuch (#v1#). Dein Online-Hof bleibt unberührt.", copy: "Kopie meines Hofs", fresh: "Neuer Hof", load1: "Einzelspieler wird vorbereitet", load2: "Deine Welt entsteht", failed: "Der Einzelspieler konnte in diesem Browser nicht starten.", none: "Diese Seite braucht den Spielserver, der gerade nicht erreichbar ist.",
  },
  turkish: {
    down: "Oyun sunucusu su an kapali.", offer: "Geri gelene kadar tek kisilik oynayabilirsin. Bu tarayicida tutulan ayri bir oyundur: çevrimiçi hesabina sayilmaz.",
    play: "Tek kisilik oyna", again: "Tekrar dene", waiting: "Sunucu birkaç saniyede bir araniyor...",
    pill: "Tek kisilik", kept: "Yalnizca bu tarayicida kayitli", back: "Oyun sunucusu geri geldi!", online: "Çevrimiçi oyna",
    over: "Bastan basla", sure: "Bu tek kisilik üs silinip bastan baslansin mi?", copyQ: "Kendi üssünün bir kopyasiyla baslamak ister misin?",
    copyT: "Son ziyaretindeki haliyle (#v1#). Çevrimiçi üssüne dokunulmaz.", copy: "Üssümün kopyasi", fresh: "Yeni üs", load1: "Tek kisilik oyun hazirlaniyor", load2: "Dünyan olusturuluyor", failed: "Tek kisilik oyun bu tarayicida baslatilamadi.", none: "Bu sayfa, su an kapali olan oyun sunucusunu gerektiriyor.",
  },
  portuguese: {
    down: "O servidor do jogo está fora do ar no momento.", offer: "Você pode jogar sozinho até ele voltar. É um jogo à parte, guardado neste navegador: nada nele conta online.",
    play: "Jogar sozinho", again: "Tentar de novo", waiting: "Procurando o servidor a cada poucos segundos...",
    pill: "Um jogador", kept: "Salvo só neste navegador", back: "O servidor do jogo voltou!", online: "Jogar online",
    over: "Recomeçar", sure: "Apagar esta base de um jogador e recomeçar?", copyQ: "Começar com uma cópia da sua base?",
    copyT: "Como estava na sua última visita (#v1#). Sua base online não é alterada.", copy: "Cópia da minha base", fresh: "Base nova", load1: "Preparando o modo de um jogador", load2: "Criando o seu mundo", failed: "O modo de um jogador não conseguiu iniciar neste navegador.", none: "Essa página precisa do servidor do jogo, que está fora do ar.",
  },
  spanish: {
    down: "El servidor del juego no está disponible ahora mismo.", offer: "Puedes jugar en solitario hasta que vuelva. Es una partida aparte, guardada en este navegador: nada de ella cuenta en línea.",
    play: "Jugar en solitario", again: "Reintentar", waiting: "Buscando el servidor cada pocos segundos...",
    pill: "En solitario", kept: "Guardado solo en este navegador", back: "¡El servidor del juego ha vuelto!", online: "Jugar en línea",
    over: "Empezar de nuevo", sure: "¿Borrar esta base en solitario y empezar de nuevo?", copyQ: "¿Empezar con una copia de tu base?",
    copyT: "Como estaba en tu última visita (#v1#). Tu base en línea no se toca.", copy: "Copia de mi base", fresh: "Base nueva", load1: "Preparando el modo en solitario", load2: "Creando tu mundo", failed: "El modo en solitario no pudo iniciarse en este navegador.", none: "Esa página necesita el servidor del juego, que no está disponible.",
  },
};
const realStore = (() => { try { return window.localStorage; } catch { return null; } })();
const realTab = (() => { try { return window.sessionStorage; } catch { return null; } })();
const language = (() => {
  const asked = params.get("language");
  if (asked && WORDS[asked]) return asked;
  try {
    for (let i = 0; realStore && i < realStore.length; i++) {
      const k = realStore.key(i)!;
      if (k.endsWith("/bymr_data")) { const l = JSON.parse(realStore.getItem(k) || "{}").language; if (WORDS[l]) return l as string; }
    }
  } catch { /* none kept */ }
  return ({ fr: "french", de: "german", tr: "turkish", pt: "portuguese", es: "spanish" } as Record<string, string>)[(navigator.language || "").slice(0, 2)] ?? "english";
})();
const word = (k: string, v = "") => (WORDS[language][k] ?? WORDS.english[k]).replace("#v1#", v);

// ------------------------------------------------------------------------------------------- the browser's own database
const DB = "io-yard-copy";
const kv = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> =>
  new Promise((ok, no) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const r = fn(open.result.transaction("kv", mode).objectStore("kv"));
      r.onsuccess = () => { ok(r.result as T); open.result.close(); };
      r.onerror = () => { no(r.error); open.result.close(); };
    };
  });

let keptAt = 0;
/**
 * The player's own yard as the server just gave it, kept in this browser for single player to start from (BASE.ts, each
 * time their own main yard is loaded online; at most every 5 minutes). Only the yard: no login, no address.
 */
const COPIED = ["buildingdata", "buildinghealthdata", "buildingkeydata", "buildingresources", "researchdata", "stats", "academy", "rewards", "monsters", "resources", "lockerdata", "inventory", "storedata", "quests", "krallen", "siege", "mushrooms", "champion", "points", "basevalue", "credits", "tutorialstage", "flinger", "catapult", "level", "basename"];
export const keepYard = (name: string, data: Record<string, unknown>): void => {
  if (single || Date.now() - keptAt < 300_000) return;
  keptAt = Date.now();
  try {
    const fields: Record<string, unknown> = {};
    for (const k of COPIED) if (data[k] !== undefined) fields[k] = data[k];
    const copy: Copy = { name, at: Date.now(), fields: JSON.parse(JSON.stringify(fields)) };
    void kv("readwrite", (s) => s.put(copy, "yard")).catch(() => 0);
  } catch { /* a browser that keeps nothing */ }
};

// ----------------------------------------------------------------------------------------------- is the server there?
const answers = async (url: string, ms: number): Promise<boolean> => {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try { return (await realFetch(`${url}connection?t=${Date.now()}`, { cache: "no-store", signal: stop.signal })).ok; } catch { return false; } finally { clearTimeout(timer); }
};
const go = (one: boolean) => {
  const u = new URL(location.href);
  if (one) u.searchParams.set("single", "1"); else u.searchParams.delete("single");
  u.searchParams.delete("token");
  try { if (single && !one) realTab?.setItem("io-from-single", "1"); } catch { /* none */ }
  if (u.href === location.href) location.reload(); else location.replace(u.href);
};

const css = `
.io-sp{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:16px;background:rgba(8,2,1,.72);font:15px/1.45 system-ui,sans-serif;color:#f2dcc8;-webkit-user-select:none;user-select:none}
.io-sp>div{width:min(440px,100%);box-sizing:border-box;padding:22px 22px 18px;border-radius:12px;background:#2a0d07;box-shadow:0 0 0 2px #7a3216,0 18px 60px rgba(0,0,0,.6);text-align:center}
.io-sp h2{margin:0 0 8px;font:400 24px/1.2 Groboldov,Impact,sans-serif;color:#ffc65a}
.io-sp p{margin:0 0 14px}.io-sp small{display:block;margin-top:12px;color:#c99b7c;min-height:1.3em}
.io-sp button,.io-pill button{font:600 15px system-ui,sans-serif;cursor:pointer;border:0;border-radius:8px;padding:11px 18px;margin:4px;color:#2a0d07;background:linear-gradient(#ffe07a,#ff9a2e);touch-action:manipulation}
.io-sp button.b,.io-pill button.b{color:#f2dcc8;background:#5a2414}
.io-pill{position:fixed;left:50%;bottom:calc(6px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:99990;display:flex;align-items:center;gap:6px;max-width:calc(100vw - 12px);padding:3px 10px;border-radius:14px;background:rgba(42,13,7,.88);box-shadow:0 0 0 1px #7a3216;font:12px/1.5 system-ui,sans-serif;color:#ffd8b0;cursor:pointer;-webkit-user-select:none;user-select:none}
.io-pill span{color:#c99b7c}.io-pill button{font-size:12px;padding:4px 10px;margin:0}.io-pill:not(.open) .more{display:none}.io-pill.back{padding:6px 12px;font-size:14px;background:#3d1a08;box-shadow:0 0 0 2px #ffb03a}`;
const style = () => { if (!document.getElementById("io-sp-css")) { const s = document.createElement("style"); s.id = "io-sp-css"; s.textContent = css; document.head.append(s); } };
const make = (tag: string, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };

/** A box over the loading page; the button pressed (its place), or never. */
const box = (title: string, text: string, buttons: string[], note = "") => {
  style();
  const veil = make("div", "", "io-sp"), inner = make("div"), small = make("small", note);
  inner.append(make("h2", title), make("p", text));
  const pressed = new Promise<number>((ok) => buttons.forEach((b, i) => { const e = make("button", b, i ? "b" : ""); e.onclick = () => ok(i); inner.append(e); }));
  inner.append(small);
  veil.append(inner);
  document.body.append(veil);
  return { pressed, close: () => veil.remove(), note: (t: string) => { small.textContent = t; } };
};

/** Pages, the server away: said so, asked for every few seconds, single player offered. Settles once it answers. */
const untilThere = async (): Promise<void> => {
  if (await firstLook) return;
  // (a restart, or one lost request: another look before anything is said)
  await new Promise((r) => setTimeout(r, 1500));
  if (await answers(page!.api, 6000)) return;
  const b = box(word("down"), folder ? word("offer") : "", folder ? [word("play"), word("again")] : [word("again")], word("waiting"));
  void b.pressed.then((i) => go(!!folder && i === 0));
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    if (await answers(page!.api, 5000)) { b.close(); return; }
  }
};

let outageBox = false;
/** The server gone in the middle of a game and not back within the minute the game holds its requests (IoServerHold). */
export const outage = async (): Promise<void> => {
  if (!page || single || !folder || outageBox || (await answers(page.api, 6000))) return;
  outageBox = true;
  const b = box(word("down"), word("offer"), [word("play"), "✕"], word("waiting"));
  let open = true;
  void b.pressed.then((i) => { open = false; b.close(); if (i === 0) go(true); });
  while (open) {
    await new Promise((r) => setTimeout(r, 5000));
    if (open && (await answers(page.api, 5000))) { open = false; b.close(); }
  }
  // (closed by the player: not said again for ten minutes)
  setTimeout(() => { outageBox = false; }, 600_000);
};

// ------------------------------------------------------------------------------------------------------- single player
const realFetch = window.fetch.bind(window);
/** Kept with the real game's: how it looks and sounds. Everything else single player keeps is its own. */
const SHARED = /^(bymr-web-settings|bymr-mute|io_lighting2|io_tilt|io_nod_off|bymr-gl-black|io_dropscale2)$/;
const ownStore = (real: Storage | null, prefix: string): Storage => {
  const memory = new Map<string, string>();
  const k = (key: string) => (SHARED.test(key) ? key : prefix + key);
  const keys = () => (real ? Object.keys(real).filter((x) => x.startsWith(prefix)) : [...memory.keys()]);
  const store = {
    getItem: (key: string) => { try { return real ? real.getItem(k(key)) : memory.get(k(key)) ?? null; } catch { return null; } },
    setItem: (key: string, v: string) => { if (real) real.setItem(k(key), String(v)); else memory.set(k(key), String(v)); },
    removeItem: (key: string) => { try { if (real) real.removeItem(k(key)); else memory.delete(k(key)); } catch { /* blocked */ } },
    clear: () => { for (const x of keys()) { if (real) real.removeItem(x); else memory.delete(x); } },
    key: (i: number) => keys()[i]?.slice(prefix.length) ?? null,
  };
  return new Proxy(store as never, { get: (t: any, p) => (p === "length" ? keys().length : t[p]), ownKeys: () => keys().map((x) => x.slice(prefix.length)), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
};

const worker = single ? new Worker(new URL(`${folder}worker.js?v=${encodeURIComponent((window as any).__BYMR_VERSION ?? "")}`, document.baseURI), { type: "module" }) : null;
const waiting = new Map<number, (m: any) => void>();
let asked = 0;
const tell = (m: object): Promise<any> => new Promise((ok) => { const id = ++asked; waiting.set(id, ok); worker!.postMessage({ id, ...m }); });
let begun: Promise<{ fresh: boolean }> = Promise.resolve({ fresh: false });
let stage = "";

const singleFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith(SINGLE)) return realFetch(input, init);
  const path = url.slice(SINGLE.length - 1);
  if (/^\/(web|assets|gamestage|docs|guide)\//.test(path)) return realFetch(location.origin + path, { signal: init?.signal, cache: init?.cache });
  await begun;
  const headers: Record<string, string> = { "user-agent": navigator.userAgent };
  new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
  const b = init?.body;
  const body = b == null ? "" : typeof b === "string" ? b : b instanceof Uint8Array ? new TextDecoder().decode(b) : await new Response(b).text();
  const { reply } = await tell({ ask: { method: (init?.method ?? "GET").toUpperCase(), url: path, headers, body } });
  const none = reply.status === 204 || reply.status === 304;
  return new Response(none ? null : reply.body, { status: reply.status, headers: reply.headers });
};

/** What the game starts with: its server, its login. Settles when it may start. */
export const ready = async (parameters: Record<string, string>): Promise<void> => {
  if (!page) return;
  parameters.serverUrl = api!;
  parameters.cdnUrl = `${location.origin}/`;
  if (!single) {
    await untilThere();
    // (back from single player: this tab's own login goes on; it could not sign out, the server being away, and would be
    // asked whether to sign out "another" game)
    try {
      if (realTab?.getItem("io-from-single")) {
        realTab.removeItem("io-from-single");
        const mine = realTab.getItem("bymr_tab_session");
        if (mine && !parameters.token) parameters.token = mine;
      }
    } catch { /* none */ }
    return;
  }
  let first = false;
  try {
    const { fresh } = await begun;
    first = fresh;
    let copy: Copy | undefined;
    if (fresh) {
      const had = await kv<Copy | undefined>("readonly", (s) => s.get("yard")).catch(() => undefined);
      if (had?.fields?.buildingdata) {
        const b = box(word("copyQ"), word("copyT", new Date(had.at).toLocaleString()), [word("copy"), word("fresh")]);
        if ((await b.pressed) === 0) copy = had;
        b.close();
      }
    }
    const { token, error } = await tell({ player: { copy, language } });
    if (!token) throw new Error(error || "no login");
    parameters.token = token;
    pill();
  } catch (e) {
    console.error("[single player]", stage, e);
    const b = box(word("failed"), first ? "" : String((e as Error)?.message ?? e).slice(0, 160), [word("again"), word("online")]);
    go((await b.pressed) === 0);
    await new Promise(() => {});
  }
};

/** The small line at the bottom: that this is single player; the way back once the server is there. */
const pill = () => {
  style();
  const p = make("div", "", "io-pill"), note = make("span", word("kept"), "more"), over = make("button", word("over"), "b more") as HTMLButtonElement, on = make("button", word("online"), "more") as HTMLButtonElement;
  const name = make("b", word("pill"));
  p.append(name, note, over, on);
  on.style.display = "none";
  p.onclick = () => p.classList.toggle("open");
  over.onclick = async (e) => {
    e.stopPropagation();
    const b = box(word("over"), word("sure"), [word("again") === "" ? "" : word("over"), "✕"]);
    const yes = (await b.pressed) === 0;
    b.close();
    if (!yes) return;
    await tell({ wipe: true });
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* none */ }
    location.reload();
  };
  on.onclick = async (e) => { e.stopPropagation(); await tell({ keep: true }).catch(() => 0); go(false); };
  document.body.append(p);
  const look = async () => {
    if (await answers(page!.api, 5000)) {
      name.textContent = word("back");
      on.style.display = "";
      note.style.display = "none";
      p.classList.add("open", "back");
      return;
    }
    setTimeout(look, 20_000);
  };
  void look();
};

/** A page of the server's own (the guide, the panel), asked for in single player: the files there are, or said so. */
const openPage = (url: string): boolean => {
  if (!url.startsWith(SINGLE)) return false;
  const file = ({ faq: "faq.html", shiny: "shiny.html", schedule: "schedule.html" } as Record<string, string>)[url.slice(SINGLE.length).split(/[?#]/)[0]];
  if (file) realOpen(`${location.origin}/docs/${file}`, "_blank");
  else { const b = box(word("pill"), word("none"), ["OK"]); void b.pressed.then(b.close); }
  return true;
};
const realOpen = window.open.bind(window);

let firstLook: Promise<boolean> = Promise.resolve(true);
if (single) {
  Object.defineProperty(window, "localStorage", { configurable: true, value: ownStore(realStore, "single:") });
  Object.defineProperty(window, "sessionStorage", { configurable: true, value: ownStore(realTab, "single:") });
  window.fetch = singleFetch as typeof fetch;
  window.open = ((url?: string | URL, ...rest: any[]) => (url && openPage(String(url)) ? null : realOpen(url, ...rest))) as typeof window.open;
  begun = new Promise((ok, no) => {
    worker!.onerror = (e) => no(new Error(e.message || "worker"));
    worker!.onmessage = (e) => {
      const m = e.data;
      if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.stage) { stage = m.stage; const t = document.querySelector(".io-boot p"); if (t) t.textContent = `${word(m.stage === "server" ? "load2" : "load1")}...`; } else if (m.failed) no(new Error(m.failed)); else if (m.ready) ok({ fresh: m.fresh });
    };
  });
  begun.catch(() => 0);
  worker!.postMessage({ begin: new URL(folder, document.baseURI).href });
  // (nothing keeps a browser from throwing a page's data away when it is short of room, but this asks it not to)
  void (navigator as any).storage?.persist?.().catch?.(() => 0);
} else if (page) {
  const own = page.api, kits = `${location.origin}/assets/kits/`;
  // (the login's cookies are the server's, at another address: sent there, and there only)
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    // (the outposts' kits: the server makes and changes those while it runs, so the site's copy may be old, or not there)
    if (url.startsWith(kits)) return realFetch(`${own}assets/kits/${url.slice(kits.length)}`, init).then((r) => (r.ok ? r : realFetch(input, init)), () => realFetch(input, init));
    if (!url.startsWith(own)) return realFetch(input, init);
    // (the browser asks another address first whether it may send a login header: a second trip for each address asked,
    // and one Safari drops when the page closes, with the last save or the sign-out waiting on it. With the login in the
    // form nothing is asked. The server's middleware/loginInForm.ts)
    if (init?.method === "POST" && typeof init.body === "string") {
      const headers = new Headers(init.headers), login = /^Bearer (.+)$/.exec(headers.get("Authorization") ?? "")?.[1];
      if (login && /^application\/x-www-form-urlencoded/.test(headers.get("Content-Type") ?? "")) {
        headers.delete("Authorization");
        return realFetch(input, { ...init, headers, credentials: "include", body: `${init.body}${init.body && "&"}iologin=${encodeURIComponent(login)}` });
      }
    }
    return realFetch(input, { ...init, credentials: "include" });
  }) as typeof fetch;
  firstLook = answers(own, 6000);
  // (logins made before the page moved here: their cookies are this address's alone; asked once to make them the server's too)
  try {
    if (realStore && !realStore.getItem("io-carried")) {
      firstLook = Promise.all([firstLook, realFetch("/api/v1.7.3-beta/player/carrylogins", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "v=1" })
        .then((r) => { if (r.ok) realStore.setItem("io-carried", "1"); }).catch(() => 0)]).then(([there]) => there);
    }
  } catch { /* a browser that keeps nothing */ }
}
(window as any).__ioKeepYard = keepYard;
(window as any).__ioOutage = outage;
/** For the tests. */
(window as any).__ioSingle = single ? { sql: (q: string, p?: unknown[]) => tell({ sql: q, params: p }), keep: () => tell({ keep: true }) } : null;
