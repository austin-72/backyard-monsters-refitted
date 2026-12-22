/**
 * (Inferno-only, 22 December) The embedded pictures that come after the start. Two thirds of the art the game
 * downloaded before it could begin (4.7 of 7 MB) was other yards' grounds and Map Room 2's tiles, which the player's
 * own yard doesn't show. A release build names them in the art file's index (tools/build.ts, LATER) and they come:
 *   - a yard's ground: with that yard's answer from the server, before the yard is built (MAPBG.ioPrefetch), or when a
 *     window shows it. The player's own is asked for as the page opens (MAPBG.ioEarly);
 *   - Map Room 2's tiles and the screenshot frames: in one file (later.bin) once the yard and its own pictures are in, or when the map is
 *     opened, whichever is first (the map waits for it: MapRoom.ReadyToShow).
 * Without the art in one file (a development build) nothing is late: all of it is in before the game starts.
 *
 * The player fills this in (src/player/preload.ts). A picture made while it is still on its way starts empty, at its
 * own size, and is filled when it comes (BitmapData).
 */
export const lateArt: {
  /** The pictures not in yet: their path ("/_assets/hellyard/x.jpg") and size. Taken off as they come in. */
  sizes: Map<string, [number, number]>;
  /** Those given up on (asked for four times): used empty, at their size. */
  lost: Map<string, [number, number]>;
  /** The ones that come together in later.bin (a part of `sizes`). */
  pack: Set<string>;
  /** Asks for these pictures; done when each is in or has failed. */
  load: (paths: string[]) => Promise<void>;
} = { sizes: new Map(), lost: new Map(), pack: new Set(), load: () => Promise.resolve() };

/** The picture a game class embeds. */
export function artOf(cls: any): string {
  return cls?.$embed?.source ?? "";
}

/** Those of the classes' pictures that aren't in yet. */
export function artMissing(classes: any[]): string[] {
  return lateArt.sizes.size ? classes.map(artOf).filter((p) => lateArt.sizes.has(p)) : [];
}

/** Asks for the classes' pictures and calls go() when they are in, `waitMs` later at most. */
export function artWanted(classes: any[], waitMs: number, go: () => void): void {
  let done = false;
  const once = () => { if (!done) { done = true; go(); } };
  lateArt.load(artMissing(classes)).then(once, once);
  setTimeout(once, waitMs);
}

/** Is later.bin's art in (Map Room 2's tiles)? Asks for it when it isn't. */
export function packArtIn(): boolean {
  if (!lateArt.pack.size) return true;
  lateArt.load([...lateArt.pack]).catch(() => {});
  return false;
}

/** The first yard is up, its own pictures in (ImageCache.ioBackNow): later.bin's art may come. */
export function artAfterStart(): void {
  packArtIn();
}
