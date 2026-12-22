import { mr3WildGen, mr3WildTribe } from "../../../../services/maproom/v3/mr3Wild.js";
import type { Loaded } from "@mikro-orm/core";
import { EnumBaseRelationship } from "../../../../enums/EnumBaseRelationship.js";
import { EnumYardType } from "../../../../enums/EnumYardType.js";
import { mr3MolochLevel } from "../../../../services/maproom/v3/mr3Tribes.js";
import { WorldMapCell } from "../../../../database/models/worldmapcell.model.js";
import { generateBaseId } from "../../../../utils/generateBaseId.js";
import type { CellData } from "../../../../types/CellData.js";
import { MapRoomVersion } from "../../../../enums/MapRoom.js";

export type TribeOutpostCellFields = "*" | "save.damage" | "save.destroyed";

type Cell = Loaded<WorldMapCell, "save", TribeOutpostCellFields>;

export const tribeOutpostCell = (cell: Pick<Cell, "x" | "y" | "base_type"> & { save?: { damage: number; destroyed: number } | null }, worldId: string): CellData => {
  const [cellX, cellY] = [cell.x, cell.y];

  // (Inferno-only, 17 December: now and then Moloch's, at Moloch's level: mr3CellTribe)
  // (17 December: a tribe yard that moved (mr3Wild) keeps its own tribe and level)
  const tribe = mr3WildTribe(worldId, cellX, cellY);
  const genCell = mr3WildGen(worldId, cellX, cellY);
  const baseid = generateBaseId(worldId, cellX, cellY, MapRoomVersion.V3);

  const altitude = 5 + (cellX * 73 + cellY * 31) % 45;

  return {
    uid: 0,
    b: EnumYardType.EMPTY,
    bid: baseid,
    n: tribe.name,
    tid: tribe.tid,
    x: cellX,
    y: cellY,
    i: altitude,
    l: tribe.moloch ? mr3MolochLevel(genCell?.level ?? 0) : genCell?.level ?? 0,
    rel: EnumBaseRelationship.ENEMY,
    dm: cell?.save?.damage || 0,
    d: cell?.save?.destroyed || 0,
  };
};
