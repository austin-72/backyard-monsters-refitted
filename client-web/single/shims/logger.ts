/** The server's log, in the browser's console: only what went wrong. */
const line = (level: "log" | "warn" | "error") => (m: unknown, p?: unknown) => { if (level !== "log" || (globalThis as any).ioSingleVerbose) console[level]("[single player]", m, ...(p === undefined ? [] : [p])); };
const log = line("log"), warn = line("warn"), error = line("error");
export const logger: any = { trace() {}, debug() {}, info: log, warn, warning: warn, error, fatal: error, getChild: () => logger, with: () => logger };
