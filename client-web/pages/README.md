# The site on Cloudflare Pages

Since 22 December the game's page (the code, the art, the texts) is served by **Cloudflare Pages**, project `inferno-mr2`, at
`https://inferno.maproom2.com/`. The game server is only its API, at **`https://infernoapi.maproom2.com/`** (the tunnel). So the
page opens even when the server is down, and then offers **single player** (`../single/README.md`).

| File | What it does |
| --- | --- |
| `build.ts` | makes `dist-pages/` from the built game (`dist/`), single player (`dist-single/`) and `server/public` (pictures, texts, docs) |
| `worker.js` | the server's old addresses at the site's name: passed on to the API, or sent there (guide, admin panel) |
| `../src/player/site.ts` | in the page: which server it plays on, "the server is down", single player |

`publish-web.cmd` does all of it: it builds the three, deploys with Wrangler, then puts the build on the server too (which then asks
open games to reload). `SKIP_PAGES=1` leaves Pages out. By hand, in `client-web`:

```
npx tsx single/build.ts
npx tsx pages/build.ts
npx wrangler pages deploy dist-pages --project-name inferno-mr2 --branch main
```

**In Cloudflare** (once): the tunnel's public hostname `infernoapi.maproom2.com` -> `http://localhost:3001`; the Pages project's custom
domain `inferno.maproom2.com` (which takes the place of that name's tunnel record).

**Logins.** The page and the API are two addresses of one domain. The login's cookies are the domain's (`server/src/utils/siteCookies.ts`);
the ones from before are carried over the first time (`site.ts`, `/api/<v>/player/carrylogins`). Which sites may use them:
`InfernoOnlyConfig.site.origins`. A preview address (`*.pages.dev`) is another domain: browsers don't send it the cookies, so there
only single player can be tried.

**Back to the server alone**: point `inferno.maproom2.com` at the tunnel again. The server still has the whole site.
