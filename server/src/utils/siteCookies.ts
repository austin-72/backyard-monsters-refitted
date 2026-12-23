import type { Context } from "koa";
import { infernoOnlyConfig } from "../config/InfernoOnlyConfig.js";

/**
 * Inferno-only (22 December: the game's page on Cloudflare Pages, this server its API at another address): the login's
 * cookies (the browser's key, the saved logins), good on both addresses.
 *
 * They were the one address's own (no Domain), so the page at inferno.maproom2.com asking infernoapi.maproom2.com would
 * have had none: every player signed out. Now they are the domain's both are in. The old ones, still in the browsers,
 * are taken away as the new ones are set: with two of a name the browser sends the older first. A server reached at
 * another address (localhost, someone else's install) sets them as before.
 */
const DOMAIN = (process.env.SITE_COOKIE_DOMAIN ?? infernoOnlyConfig.site?.cookieDomain ?? "").toLowerCase();

const domainFor = (ctx: Context): string | null => {
  const host = String(ctx.hostname || "").toLowerCase();
  return infernoOnlyConfig.enabled && DOMAIN && host.endsWith(`.${DOMAIN}`) ? DOMAIN : null;
};

/** `days` null: gone when the browser closes; 0: taken away. */
export const setSiteCookie = (ctx: Context, name: string, value: string, path: string, days: number | null): void => {
  const domain = domainFor(ctx);
  const common = { httpOnly: true, sameSite: "lax" as const, path, secure: ctx.secure };
  const life = days === null ? {} : { maxAge: days * 864e5 };
  ctx.cookies.set(name, value, { ...common, ...life, ...(domain ? { domain } : {}), overwrite: true });
  if (domain) ctx.cookies.set(name, "", { ...common, maxAge: 0, overwrite: false });
};
