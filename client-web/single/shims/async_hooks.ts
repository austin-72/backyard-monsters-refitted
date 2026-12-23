/**
 * AsyncLocalStorage for a server that answers one request at a time (worker.ts): what `run` is given holds until the
 * function it runs, and whatever that waits for, is done.
 */
export class AsyncLocalStorage<T = any> {
  private store: T | undefined;
  getStore() { return this.store; }
  enterWith(v: T) { this.store = v; }
  exit(fn: any, ...a: any[]) { return fn(...a); }
  disable() { this.store = undefined; }
  run(v: T, fn: any, ...a: any[]): any {
    const before = this.store;
    this.store = v;
    let r: any;
    try { r = fn(...a); } catch (e) { this.store = before; throw e; }
    if (r && typeof r.then === "function") return r.then((x: any) => { this.store = before; return x; }, (e: any) => { this.store = before; throw e; });
    this.store = before;
    return r;
  }
}
(globalThis as any).AsyncLocalStorage ??= AsyncLocalStorage;
export default { AsyncLocalStorage };
