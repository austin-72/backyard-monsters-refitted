/**
 * (Inferno-only, 22 December) The library's drawings and the fonts' letters in a shorter form for the way over the network:
 * whole numbers, each from the point before it, a third fewer bytes ("M83.5 11.9L84 12" is "m1670 238l10 2"). The build
 * writes them so (tools/build.ts) and checks that each comes back letter for letter; `fullPath` gives the path as it
 * was when a drawing is first drawn. One in the usual form (it starts with a capital M) is left as it is.
 */
const TOKENS = /[A-Za-z]|-?[\d.]+/g;

/** A path of M, L and Q in the short form; `units`: to the pixel (20 for the library's drawings, 1 for the letters). */
export function shortPath(d: string, units: number): string {
  const tok = d.match(TOKENS) ?? [];
  let out = "", x = 0, y = 0, i = 0, cmd = "", last = "";
  const next = () => Math.round(+tok[i++] * units);
  const add = (c: string, ns: number[]) => {
    const s = ns.map((n, j) => (j && n >= 0 ? " " : "") + n).join("");
    out += c !== last ? c + s : ns[0] < 0 ? s : " " + s;
    last = c;
  };
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    if (cmd === "M" || cmd === "L") {
      const nx = next(), ny = next();
      if (cmd === "L" && ny === y) add("h", [nx - x]);
      else if (cmd === "L" && nx === x) add("v", [ny - y]);
      else add(cmd === "M" ? "m" : "l", [nx - x, ny - y]);
      x = nx; y = ny;
    } else if (cmd === "Q") {
      const cx = next(), cy = next(), nx = next(), ny = next();
      add("q", [cx - x, cy - y, nx - cx, ny - cy]);
      x = nx; y = ny;
    } else return d; // (another kind of path: left alone)
  }
  return out;
}

/** The path as it was before `shortPath`. */
export function fullPath(s: string, units: number): string {
  if (s.charCodeAt(0) !== 109 /* m */) return s;
  const tok = s.match(TOKENS)!;
  let out = "", x = 0, y = 0, i = 0, cmd = "";
  const f = (n: number) => String(Math.round((n * 100) / units) / 100);
  while (i < tok.length) {
    if (tok[i] >= "a") cmd = tok[i++];
    if (cmd === "h") { x += +tok[i++]; out += `L${f(x)} ${f(y)}`; }
    else if (cmd === "v") { y += +tok[i++]; out += `L${f(x)} ${f(y)}`; }
    else if (cmd === "q") {
      const cx = x + +tok[i++], cy = y + +tok[i++];
      x = cx + +tok[i++]; y = cy + +tok[i++];
      out += `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`;
    } else { x += +tok[i++]; y += +tok[i++]; out += `${cmd === "m" ? "M" : "L"}${f(x)} ${f(y)}`; }
  }
  return out;
}
