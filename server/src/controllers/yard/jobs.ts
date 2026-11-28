import type { KoaController } from "../../utils/KoaController.js";
import type { User } from "../../database/models/user.model.js";
import { Status } from "../../enums/StatusCodes.js";
import { JobsError, readJobs, writeJobs } from "../../services/yard/jobs.js";
import { logger } from "../../utils/logger.js";

/**
 * Inferno-only (28 November): the Jobs window's queue and choices for one of the player's yards, kept with the account
 * (services/yard/jobs.ts). jobs/get (baseid) answers { error: 0, jobs } (jobs null: none kept yet); jobs/set (baseid,
 * jobs as JSON) answers { error: 0, jobs } as kept. Errors: { error: "message" } (status 200).
 */
const handle = (what: string, fn: (user: User, body: Record<string, unknown>) => Promise<unknown>): KoaController => async (ctx) => {
  const user: User = ctx.authUser;
  const body = ((ctx.request.body as Record<string, unknown>) ?? {}) as Record<string, unknown>;
  ctx.status = Status.OK;
  ctx.set("Cache-Control", "no-store");
  try {
    ctx.body = { error: 0, jobs: await fn(user, body) };
  } catch (e) {
    if (e instanceof JobsError) {
      ctx.body = { error: e.message };
      return;
    }
    logger.error(`Jobs ${what}: ${e}`);
    ctx.body = { error: "Something went wrong. Try again." };
  }
};

export const jobsGet = handle("get", (user, body) => readJobs(user.userid, String(body.baseid ?? "")));

export const jobsSet = handle("set", (user, body) => writeJobs(user.userid, String(body.baseid ?? ""), body.jobs));
