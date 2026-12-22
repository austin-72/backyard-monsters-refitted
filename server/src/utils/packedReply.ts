import type { Context } from "koa";
import { brotliCompress, constants, gzip } from "zlib";
import { promisify } from "util";

import { lazyEncoding, type LazyEncoding } from "../services/maproom/v2/bulk/terrainMap.js";

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

/** A text many players are sent the same, compressed once for each encoding (in the background, when first asked for). */
export interface PackedText {
  raw: Buffer;
  brotli: LazyEncoding;
  gzip: LazyEncoding;
}

/** (22 December: the change log's 310 kB and the pictures' list were written out and compressed again for every ask) */
export const packText = (text: string): PackedText => {
  const raw = Buffer.from(text);
  return {
    raw,
    brotli: lazyEncoding(() => compressBrotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })),
    gzip: lazyEncoding(() => compressGzip(raw, { level: 9 })),
  };
};

/** The answer: JSON, in the encoding the browser takes. */
export const sendPacked = async (ctx: Context, packed: PackedText): Promise<void> => {
  ctx.type = "application/json";
  ctx.vary("Accept-Encoding");
  const accepts = ctx.headers["accept-encoding"];
  if (accepts && ctx.acceptsEncodings("br") === "br") {
    ctx.set("Content-Encoding", "br");
    ctx.body = await packed.brotli();
  } else if (accepts && ctx.acceptsEncodings("gzip") === "gzip") {
    ctx.set("Content-Encoding", "gzip");
    ctx.body = await packed.gzip();
  } else ctx.body = packed.raw;
};
