import { EntityFactory, type EntityMetadata } from "@mikro-orm/core";

/**
 * (22 December: 1.3 to 2 ms of the server for every request that has the whole yard) A yard loaded where the
 * player already points at it (every signed-in request: `populate(user, ["save"])`, or a findOne of the main yard) was
 * built by MikroORM's way for an entity it has already: the row merged into it, keeping what the code may have changed,
 * which walks every building's every field three times and compares the yard with itself twice. The entity it has is
 * only a reference, nothing but the id: there is nothing to keep. It is filled now the way a row met for the first time
 * is (`refresh`, MikroORM's own option), which ends in the same entity and the same snapshot for the next flush. One
 * loaded already, or a reference the code has written something on, is merged as before.
 */
type Create = (this: Factory, entityName: unknown, data: unknown, options?: Record<string, unknown>) => object;
interface Factory {
  create: Create;
  findEntity(data: object, meta: EntityMetadata, options: object): (Record<string, unknown> & { __helper?: { __initialized: boolean } }) | undefined;
}

const factory = EntityFactory.prototype as unknown as Factory;
const create = factory.create;

/** The entity this row is for, when all there is of it is a bare reference (its id). */
const bareReference = (self: Factory, entityName: unknown, data: unknown, options: Record<string, unknown>): boolean => {
  const meta = (entityName as { prototype?: { __meta?: EntityMetadata } })?.prototype?.__meta;
  if (!meta || meta.virtual || meta.compositePK || meta.root?.inheritanceType || !data || Object.getPrototypeOf(data) !== Object.prototype) return false;
  const exists = self.findEntity(data, meta, options);
  if (!exists || exists.__helper?.__initialized !== false) return false;
  for (const prop of meta.comparableProps) if (!prop.primary && exists[prop.name] !== undefined) return false;
  return true;
};

factory.create = function (entityName, data, options = {}) {
  if (options.merge && !options.refresh && !options.newEntity && options.initialized !== false && bareReference(this, entityName, data, options)) {
    return create.call(this, entityName, data, { ...options, refresh: true });
  }
  return create.call(this, entityName, data, options);
};
