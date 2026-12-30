import { existsSync } from "node:fs";
import { join } from "node:path";
import type { GateCtx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { cacheGit, cachePath, origin, userDir } from "./i01a15baf13e27bd88dc880d4871f2210.ts";
import { expired, readProvenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";

/**
 * Checks the registered repo's cached worktrees and their provenance, without fetching or writing.
 *
 * Reports missing or invalid provenance and unlocked dependencies as failures; expiry is information only.
 * @param ctx What pass gives the gate: the registered repo doc and its bridge.
 * @returns Nothing; prints the report, then refuses if any worktree needs a look or has an unlocked dependency.
 */
export async function i78ddf929e50e55ada5261523fb50265f(ctx: GateCtx): Promise<void> {
	const { bridge, doc } = ctx;
	// Read both cache spellings, if both exist. Never call fetchCache, which can fetch or move a legacy cache.
	const caches = [cachePath(origin(bridge, doc)), join(userDir(), "cache", `${doc.id}.git`)].filter(existsSync);
	if (caches.length === 0) throw new Error(`${String(doc.fm.name)} has no local cache to check`);
	const counts = { worktrees: 0, recorded: 0, look: 0, expired: 0, unlocked: 0 };
	for (const dir of caches) {
		const listed = cacheGit(dir, "worktree", "list", "--porcelain", "-z");
		if (!listed.ok) throw new Error(`cannot list worktrees in ${dir}: ${listed.text}`);
		for (const record of listed.text.split("\0\0")) {
			const lines = record.split("\0").filter(Boolean);
			if (!lines[0]?.startsWith("worktree ") || lines.includes("bare")) continue;
			const at = lines[0].slice(9);
			const on = lines.find((line) => line.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, "") ?? "detached";
			const locked = lines.find((line) => line === "locked" || line.startsWith("locked "));
			const prunable = lines.find((line) => line === "prunable" || line.startsWith("prunable "));
			counts.worktrees += 1;
			ctx.out(`${at} (${on})${locked === undefined ? "" : ` locked: ${locked.slice(7) || "no reason given"}`}`);
			if (prunable !== undefined || !existsSync(at)) {
				counts.look += 1;
				ctx.out(`  needs a look: its directory is gone${prunable && prunable.length > 9 ? ` (${prunable.slice(9)})` : ""}`);
				continue;
			}
			const provenance = readProvenance(at);
			if (provenance === undefined) {
				counts.look += 1;
				ctx.out("  needs a look: no valid provenance");
				continue;
			}
			counts.recorded += 1;
			for (const key of ["purpose", "created", "creator", "session", "removeWhen"] as const) {
				if (provenance[key] !== undefined) ctx.out(`  ${key}: ${provenance[key]}`);
			}
			for (const value of provenance.link ?? []) ctx.out(`  link: ${value}`);
			for (const value of provenance.dependsOn ?? []) ctx.out(`  dependsOn: ${value}`);
			if (provenance.expires !== undefined) {
				const past = expired(provenance);
				if (past) counts.expired += 1;
				ctx.out(`  expires: ${provenance.expires}${past ? " (expired)" : ""}`);
			}
			if ((provenance.dependsOn?.length ?? 0) > 0 && locked === undefined) {
				counts.unlocked += 1;
				ctx.out("  not locked, though something depends on it: lock it");
			}
		}
	}
	ctx.out(`${counts.worktrees} worktrees: ${counts.recorded} with provenance, ${counts.look} need a look, ${counts.expired} expired`);
	if (counts.look || counts.unlocked) throw new Error(`${counts.look} need a look; ${counts.unlocked} unlocked with dependencies`);
}
