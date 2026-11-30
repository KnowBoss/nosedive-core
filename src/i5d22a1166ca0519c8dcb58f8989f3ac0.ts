import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335482f876d6808aec457f512e80 as readKbDoc } from "./i01a1335482f876d6808aec457f512e80.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import type { KindMeta } from "./i01a147171f057d019118aaa1f269f5fd.ts";
import { i01a18e40518e7f15a2066909dca2be43 as listKinds } from "./i01a18e40518e7f15a2066909dca2be43.ts";

/**
 * Lists the kinds a doc can be minted as.
 *
 * Prints a group for each owner of kinds the hero reads, and under it the kinds it declares, each spelled as `crud <kind> <gist>` takes it, with its gist beside it: bare for the hero's own kinds, `<owner>:<kind>` for any other, by the friendliest name that reaches it.
 *
 * @param ctx Where it runs, and how it reads and prints.
 * @returns Nothing; it prints the groups.
 * @nosedive-feat 01a1336b-c0b8-7cde-b7c6-285196062297
 */
export async function i5d22a1166ca0519c8dcb58f8989f3ac0(ctx: Ctx): Promise<void> {
	const bridge = findBridge(ctx.cwd);
	if (!bridge) throw new Error("not in a bridge: run `nosedive seed` first");
	const groups = listKinds(bridge, ctx.capes)
		.filter((group) => group.owner === bridge.id || group.kinds.length > 0)
		.map((group) => ({
			name: group.name,
			kinds: group.kinds
				.map((kind) => ({
					// Spellings run short name, long name, id: the first is the friendliest that no other owner answers to.
					spelling: group.owner === bridge.id ? kind.name : (kind.spellings[0] ?? `${kind.name} (no unambiguous spelling)`),
					gist: gistOf(kind.meta),
				}))
				.sort((a, b) => a.spelling.localeCompare(b.spelling)),
		}));
	const width = Math.max(0, ...groups.flatMap((group) => group.kinds.map((kind) => kind.spelling.length)));
	ctx.out(groups.map((group) => [group.name, ...group.kinds.map(({ spelling, gist }) => (gist ? `  ${spelling.padEnd(width)}  ${gist}` : `  ${spelling}`))].join("\n")).join("\n\n"));
}

/** A kind's gist, as its build recorded it, else as its doc on disk says. */
function gistOf(kind: KindMeta): string {
	if (kind.gist !== undefined) return kind.gist;
	const { repoDir, file } = kind;
	if (!repoDir || !file || !existsSync(join(repoDir, file))) return "";
	try {
		return String(readKbDoc(readFileSync(join(repoDir, file), "utf8"), file).fm.gist ?? "");
	} catch {
		return "";
	}
}
