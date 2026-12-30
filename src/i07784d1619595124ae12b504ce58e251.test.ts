// provenance [<repo>]
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { i01a2c21bd9a37334bd25ff79773250fb as writeProvenance, provenancePath } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";
import { bareGit, commitAll, git, gitRepo, ok, run, tempDir } from "../test/harness.ts";

/** A bare cache with three linked worktrees: one recorded and locked, one recorded and expired, one with no provenance. */
function cache() {
	const origin = gitRepo("prov-list-origin");
	commitAll(origin, { "README.md": "hi\n" });
	const bare = join(tempDir("prov-list-cache"), "repo.git");
	git(["clone", "-q", "--bare", origin, bare], origin);
	const root = tempDir("prov-list-wts");
	const wt = (name: string) => {
		const at = join(root, name);
		bareGit(["worktree", "add", "-q", "-b", name, at, "main"], bare);
		return at;
	};
	const kept = wt("kept");
	const old = wt("old");
	const bare1 = wt("bare1");
	writeProvenance(kept, { purpose: "runs the tasks", creator: "pilot", link: ["kb:01a2be79-e2e2-7fac-ae91-780bd117149b"], dependsOn: ["schtask:mi-tasks"], removeWhen: "never" });
	writeProvenance(old, { purpose: "an old job", creator: "codex:job", session: "j-1", link: ["job:j-1"], removeWhen: "job done", expires: "2026-01-01" });
	return { bare, kept, old, bare1 };
}

test("lists each worktree of a bare cache with its provenance and lock, marking expired and the ones that need a look", async () => {
	const { bare, kept, old, bare1 } = cache();
	const out = ok(await run(["provenance", bare], tempDir("prov-list-cwd")));
	const lines = out.split("\n");
	const block = (at: string) => {
		const start = lines.findIndex((line) => line.startsWith(`${at.replace(/\\/g, "/")} (`) || line.startsWith(`${at} (`));
		assert.ok(start >= 0, `${at} is listed:\n${out}`);
		const end = lines.findIndex((line, i) => i > start && !line.startsWith("  "));
		return lines.slice(start, end).join("\n");
	};
	assert.match(block(kept), /^\S.* \(kept\) locked: runs the tasks; see nosedive-provenance\n  purpose: runs the tasks\n  created: .+\n  creator: pilot\n  removeWhen: never\n  link: kb:01a2be79-e2e2-7fac-ae91-780bd117149b\n  dependsOn: schtask:mi-tasks$/);
	assert.match(block(old), /\(old\)\n  purpose: an old job\n[\s\S]*  session: j-1\n  removeWhen: job done\n  link: job:j-1\n  expires: 2026-01-01 \(expired\)$/);
	assert.match(block(bare1), /\(bare1\)\n  needs a look: no valid provenance$/);
	assert.equal(lines.at(-1), "3 worktrees: 2 with provenance, 1 need a look, 1 expired");
	assert.doesNotMatch(out, /\bsafe\b|\bremove\b/i);
});

test("lists from inside a worktree too, and flags one that depends on something but is not locked", async () => {
	const { kept, bare } = cache();
	bareGit(["worktree", "unlock", kept], bare);
	const out = ok(await run(["provenance"], kept));
	assert.match(out, /dependsOn: schtask:mi-tasks\n  not locked, though something depends on it: lock it/);
	assert.match(out, /3 worktrees: 2 with provenance, 1 need a look, 1 expired$/);
});

test("refuses a directory in no git repo", async () => {
	const result = await run(["provenance", tempDir("prov-list-none")], tempDir("prov-list-cwd2"));
	assert.equal(result.code, 1);
	assert.match(result.err, /is in no git repo/);
});

test("lists incomplete or malformed provenance as needs-a-look without dropping other records", async () => {
	const { bare, kept, bare1 } = cache();
	writeFileSync(provenancePath(bare1), "[provenance]\ncreated = 2026-12-01T00:00:00.000Z\n");
	const runList = async () => ok(await run(["provenance", bare], tempDir("prov-list-invalid")));
	let out = await runList();
	assert.match(out, /\(bare1\)\n  needs a look: no valid provenance/);
	assert.match(out, /3 worktrees: 2 with provenance, 1 need a look, 1 expired$/);
	writeFileSync(provenancePath(kept), "[broken\n");
	out = await runList();
	assert.match(out, /\(kept\) locked: runs the tasks; see nosedive-provenance\n  needs a look: no valid provenance/);
	assert.match(out, /3 worktrees: 1 with provenance, 2 need a look, 1 expired$/);
});
