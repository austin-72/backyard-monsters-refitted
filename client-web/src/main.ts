/**
 * Entry point. The page and the library's loading are started first (player/boot.ts), then the game's classes are set
 * up, and once the library (fonts, embedded images) is in the player starts the document class.
 *
 * (22 December) The game's classes are plain imports now, not `import("@game")` once the library was in: a bundle keeps
 * each module of a dynamic import in a function of its own, which the browser read twice and all on the page's own
 * thread (1,900 of them: 1.5 to 3 s on a phone). As plain code it reads them while the file comes in, and they are set
 * up while the art is still on its way or being unpacked. That holds as long as no class's static fields make a picture,
 * a library symbol or a text field while it is set up (none does; p22-start-test.mjs checks it): such a thing belongs in
 * as3.lazyStatics or a method.
 */
import { container, failed, ioLoad, library, onClassError, parameters, server, serverAt, shell } from "./player/boot";
import * as game from "@game";
import { classByName } from "as3";
import "./game/registry";
import { startPlayer } from "./player/Player";
import { askEarly } from "./player/early";

window.removeEventListener("error", onClassError);

askEarly(parameters, "v1.7.3-beta", () => game.GLOBAL.ioBrowserLanguage(), serverAt);

async function boot(): Promise<void> {
  await library;
  await server;
  game.MAPBG.ioEarly();
  // Debugging aid: the converted game's classes, e.g. __game.MAP._GROUND.x in the console.
  (window as any).__game = game;
  (window as any).__classByName = classByName;
  ioLoad("game", 0.3); // (QoL #239: the game's own start: the document class is made next)
  const api = await startPlayer({ container, documentClass: game.GAME, width: 760, height: 670, frameRate: 40, background: 0x0d0403, parameters, url: location.href });
  shell.attach(api);
}

boot().catch(failed);
