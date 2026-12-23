/**
 * Bundles the game server into a web worker (README.md): dist-single/worker.js and the database's files beside it.
 *   npx tsx single/build.ts          (RELEASE=1: minified)
 */
import * as esbuild from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const server = resolve(here, "../../server");
const src = join(server, "src");
const out = resolve(here, "../dist-single");
const shim = (n: string) => join(here, "shims", n);
const slash = (p: string) => p.split(sep).join("/");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/** Parts of the server that have no place in a player's browser: every export of theirs answers 404 or does nothing. */
const STUBBED = [
  /^controllers\/(guide|playerPages|whatsDifferent|stats|community|feedback)\.ts$/,
  /^controllers\/(admin|client|debug)\//,
  /^services\/admin\/(panelHtml|alerts|backupStatus|health)\.ts$/,
  /^services\/(live\/liveStream|arcade\/hub|discord\/[^/]+)\.ts$/,
  /^scripts\/anticheat\//,
  /^middleware\/(seo|requestLogging|processLanguageFile)\.ts$/,
  /^utils\/redisReconnectGuard\.ts$/,
];
/** Never in the bundle, whatever asks for them. */
const FORBIDDEN = /guide-classified|anticheat\/priv|client-keys|\.env$/;

// (the server's packages as its package.json says; publish-web's PC runs the server in Docker, so its own may be old)
{
  const want = JSON.parse(readFileSync(join(server, "package.json"), "utf8")).dependencies as Record<string, string>;
  const have = (n: string) => { const f = join(server, "node_modules", n, "package.json"); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).version : null; };
  const old = Object.entries(want).filter(([n, v]) => /^\d/.test(v) && have(n) !== v).map(([n]) => n);
  if (old.length) {
    console.log(`single: installing the server's packages (${old.slice(0, 5).join(", ")}${old.length > 5 ? "..." : ""} not as in its package.json)`);
    execSync("bun install --frozen-lockfile", { cwd: server, stdio: "inherit" });
  }
}

const files: Record<string, string> = {};
const include = (rel: string) => { const f = join(server, rel); if (existsSync(f)) files[rel] = readFileSync(f, "utf8"); else console.warn(`single: ${rel} isn't there`); };
include("public/assets/chat/emotes.json");
include("public/docs/changelog.json");
for (const f of ["public/assets/kits/inferno-kits.json"]) include(f);
if (existsSync(join(src, "game-data/anticheat/buildingProps.json"))) files["game-data/anticheat/buildingProps.json"] = readFileSync(join(src, "game-data/anticheat/buildingProps.json"), "utf8");

const node: Record<string, string> = {
  bun: shim("bun.ts"), pg: shim("pg.ts"), "pg-cursor": shim("empty.ts"), crypto: shim("crypto.ts"), zlib: shim("zlib.ts"),
  fs: shim("fs.ts"), "fs/promises": shim("fs.ts"), async_hooks: shim("async_hooks.ts"),
  v8: shim("empty.ts"), url: shim("url.ts"), nodemailer: shim("small.ts"), ws: shim("small.ts"), "koa2-ratelimit": shim("small.ts"), bcrypt: shim("small.ts"), jsonwebtoken: shim("small.ts"), depd: shim("depd.ts"),
};
const jspm = join(here, "node_modules/@jspm/core/nodelibs/browser");

const plugin: esbuild.Plugin = {
  name: "single",
  setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => {
      if (a.path === "virtual:files") return { path: "files", namespace: "files" };
      if (a.kind === "entry-point") return;
      const name = a.path.replace(/^node:/, "");
      // (an older package's require() of one of these: the module itself, not an object with it as `default`)
      if (a.kind === "require-call" && a.namespace !== "cjs" && (node[name] || (existsSync(join(jspm, `${name}.js`)) && name !== "events"))) return { path: a.path, namespace: "cjs" };
      if (node[name]) return { path: node[name] };
      if (/^[a-z_0-9]+(\/[a-z]+)?$/.test(name) && existsSync(join(jspm, `${name}.js`)) && !["events", "buffer"].includes(name)) return { path: join(jspm, `${name}.js`) };
      if (name === "events") return { path: join(here, "node_modules/events/events.js") };
      if (name === "buffer") return { path: join(jspm, "buffer.js") };
      if (a.path.startsWith(".") && slash(a.resolveDir).startsWith(slash(src))) {
        const full = resolve(a.resolveDir, a.path).replace(/\.js$/, ".ts");
        const rel = slash(relative(src, full));
        if (rel === "server.ts") return { path: join(here, "server.ts") };
        if (rel === "utils/logger.ts") return { path: shim("logger.ts") };
        if (FORBIDDEN.test(rel)) throw new Error(`single: ${rel} must not be in the bundle`);
        if (STUBBED.some((r) => r.test(rel))) return { path: full, namespace: "stub" };
      }
    });
    b.onLoad({ filter: /.*/, namespace: "files" }, () => ({ contents: `export default ${JSON.stringify(files)}`, loader: "js" }));
    b.onLoad({ filter: /.*/, namespace: "cjs" }, (a) => ({ resolveDir: here, loader: "js", contents: `const m = require(${JSON.stringify(a.path)}); module.exports = m.default ?? m;` }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => {
      const text = readFileSync(a.path, "utf8");
      const names = new Set<string>();
      for (const m of text.matchAll(/^export (?:async )?(?:const|let|function\*?|class|enum) (\w+)/gm)) names.add(m[1]);
      for (const m of text.matchAll(/^export \{([^}]*)\}/gm)) for (const n of m[1].split(",")) { const x = n.trim().split(/\s+as\s+/).pop()!.trim(); if (x && !x.startsWith("type ")) names.add(x); }
      return { resolveDir: here, loader: "js", contents: `import { nothing } from ${JSON.stringify(shim("nothing.ts"))};\n${[...names].map((n) => `export const ${n} = nothing;`).join("\n")}\nexport default nothing;` };
    });
    // (import.meta.url / dirname: the server's folder, as shims/fs.ts names its files)
    b.onLoad({ filter: /\.ts$/ }, (a) => {
      if (!slash(a.path).startsWith(slash(src))) return;
      const text = readFileSync(a.path, "utf8");
      if (!text.includes("import.meta")) return;
      const dir = "/" + slash(relative(src, dirname(a.path)));
      return { loader: "ts", contents: text.replaceAll("import.meta.url", JSON.stringify(`file://${dir}/x`)).replaceAll("import.meta.dirname", JSON.stringify(dir)) };
    });
  },
};

const release = process.env.RELEASE === "1";
const r = await esbuild.build({
  absWorkingDir: here,
  entryPoints: ["worker.ts"],
  bundle: true, format: "esm", platform: "browser", target: "es2022",
  mainFields: ["module", "main"], conditions: ["import", "browser", "default"],
  outfile: join(out, "worker.js"),
  loader: { ".sql": "text" },
  nodePaths: [join(server, "node_modules"), join(here, "node_modules")],
  tsconfigRaw: { compilerOptions: { target: "es2022", useDefineForClassFields: true } },
  keepNames: true, minify: release, metafile: true, sourcemap: release ? false : "linked", plugins: [plugin], logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"' },
});
const lite = join(here, "node_modules/@electric-sql/pglite/dist");
for (const f of ["pglite.wasm", "pglite.data", "initdb.wasm"]) cpSync(join(lite, f), join(out, f));
writeFileSync(join(out, "meta.json"), JSON.stringify(r.metafile));
const inputs = Object.entries(r.metafile!.outputs).find(([k]) => k.endsWith("worker.js"))![1].inputs;
console.log(`single: worker.js ${(statSync(join(out, "worker.js")).size / 1e6).toFixed(1)} MB, ${Object.keys(inputs).length} modules`);
console.log(Object.entries(inputs).map(([k, v]) => [k, v.bytesInOutput] as const).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `  ${Math.round(n / 1000)} kB ${k}`).join("\n"));
