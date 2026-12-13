import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i9dfd0b735ec95af1948f2b3311749c52 as dock } from "./i9dfd0b735ec95af1948f2b3311749c52.ts";

/**
 * Checks a repo, or a feat's repos, out in the hero's workspace on a branch.
 *
 * As `nosedive --at workspace dock <ref>` does, with each repo on the branch given in place of the tree's own.
 *
 * @param ref What to dock: a repo or feat quid, a remote, or a repo name.
 * @param branch The branch to put each repo on.
 * @param ctx Where it runs, and how it reads and prints.
 * @returns Nothing; it prints where it docked.
 * @nosedive-feat 01a1336b-c0b8-7cde-b7c6-285196062297
 */
export async function i1d3fee25d35d5b4ab93881e8f2eb5fe7(ref: string, branch: string, ctx: Ctx): Promise<void> {
	return dock(ref, undefined, ctx, branch);
}
