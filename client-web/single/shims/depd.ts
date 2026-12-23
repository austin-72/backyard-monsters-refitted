/**
 * depd (Koa's packages say with it that something of theirs is old): it reads Chrome's own kind of stack traces while it
 * loads, which Safari, and so every browser on an iPhone or iPad, doesn't have. Here it says nothing.
 */
const depd = () => {
  const say: any = () => {};
  say.function = (fn: unknown) => fn;
  say.property = () => {};
  return say;
};
export default depd;
