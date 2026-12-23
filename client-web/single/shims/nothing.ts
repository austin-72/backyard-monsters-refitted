/** What a left-out part of the server gives: anything asked of it is this again; as a request's handler, 404. */
export const nothing: any = new Proxy(function () {}, {
  get: (_, p) => (p === "then" || p === Symbol.toPrimitive || p === Symbol.iterator || p === "toJSON" ? undefined : p === "length" ? 2 : p === "name" ? "nothing" : p === "prototype" ? {} : nothing),
  apply: () => nothing,
});
