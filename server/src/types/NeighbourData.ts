/**
 * Represents the data for an Inferno Map Room neighbour.
 */
export interface NeighbourData {
  userid: number;
  baseid: string;
  level: number;
  username: string;
  attacksto?: number;
  attacksfrom?: number;
  attacksTodayCount: number;
  attacksTodayDate: number;
  helpsto?: number;
  helpsfrom?: number;
  retaliatecount?: number;
  seentime?: number;
  baseseed?: number;
  attacker?: string;
  friend?: number;
  saved?: number;
  attackpermitted?: number;
  basename?: string;
  ownerName?: string;
  pic?: string;
  destroyed?: number;
  description?: string;
  type?: number;
  wm?: number;
  /** Inferno-only Map Room 1 (services/maproom/v1/ioMapRoom1.ts, ioMr1Details): alliance, Blood Oath points, online. */
  io_aid?: number;
  io_tag?: string;
  io_aimg?: number;
  io_crest?: string | null;
  io_rel?: number;
  io_war?: number;
  io_online?: number;
}
