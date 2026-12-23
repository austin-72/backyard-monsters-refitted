import type { Context, Next } from "koa";
import { infernoOnlyConfig } from "../config/InfernoOnlyConfig.js";
import { SITE_ORIGINS } from "./corsCacheControlSetup.js";

/**
 * Inferno-only (22 December): the game's page is on another address than the server (Cloudflare Pages), and a browser asks
 * another address first whether it may send a login header: a second trip, and one that Safari (every iPhone) drops when
 * the page closes, so the last save was lost and the next visit told the account was "already playing". The site sends the
 * login in the form instead (`iologin`; client-web's src/player/site.ts), which needs no asking; here it is put where it
 * always is, and taken out of the form before anything reads or logs it. From the game's own site only.
 */
export const loginInForm = async (ctx: Context, next: Next) => {
  const body = ctx.request.body as Record<string, unknown> | undefined;
  if (body && typeof body === "object" && "iologin" in body) {
    const login = body.iologin;
    delete body.iologin;
    const origin = String(ctx.headers.origin ?? "");
    if (infernoOnlyConfig.enabled && ctx.method === "POST" && !ctx.headers.authorization && typeof login === "string" && login && SITE_ORIGINS.has(origin)) ctx.headers.authorization = `Bearer ${login}`;
  }
  await next();
};
