import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { expired, readProvenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";

/**
 * Lists each worktree of a repo with its provenance: who made it, why, its links and its lock.
 *
 * Reads `git worktree list --porcelain` and each worktree's `nosedive-provenance` file. A worktree with no valid file needs a look; one past
 * its `expires` is marked expired. It only reads: it never proposes removing a worktree, and never removes one.
 *
 * @param repo Any directory of the repo, a bare cache included; where it runs when not given.
 * @param ctx Where it runs, and how it reads and prints.
 * @returns Nothing; it prints each worktree, then a count.
 * @nosedive-feat 01a1336b-c0b8-7cde-b7c6-285196062297
 */
export async function i07784d1619595124ae12b504ce58e251(repo: string | undefined, ctx: Ctx): Promise<void> {
	const dir = resolve(ctx.cwd, repo ?? ".");
	if (!existsSync(dir)) throw new Error(`${dir} is not there`);
	// A bare cache is named with --git-dir, so this works under safe.bareRepository=explicit.
	const bare = git(["--git-dir", dir, "rev-parse", "--is-bare-repository"], dir);
	const base = bare.ok && bare.text === "true" ? ["--git-dir", dir] : ["-C", dir];
	const listed = git([...base, "worktree", "list", "--porcelain", "-z"], dir);
	if (!listed.ok) throw new Error(`${dir} is in no git repo: ${listed.text}`);
	const counts = { worktrees: 0, recorded: 0, look: 0, expired: 0 };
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
		if ((provenance.dependsOn?.length ?? 0) > 0 && locked === undefined) ctx.out("  not locked, though something depends on it: lock it");
	}
	ctx.out(`${counts.worktrees} worktrees: ${counts.recorded} with provenance, ${counts.look} need a look, ${counts.expired} expired`);
}

function git(args: string[], cwd: string): { ok: boolean; text: string } {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	return { ok: result.status === 0, text: (result.status === 0 ? result.stdout : result.stderr || result.stdout || "").trim() };
}
