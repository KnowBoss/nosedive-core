import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { i01a2c21bd9a37334bd25ff79773250fb as writeProvenance, expired, lockState, provenancePath, readProvenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";
import { bareGit, commitAll, git, gitRepo, tempDir } from "../test/harness.ts";

/** A bare cache, as nosedive keeps one, with a linked worktree on a branch; per-worktree config on, as in a user's cache. */
function cacheWithWorktree(label: string) {
	const origin = gitRepo(`${label}-origin`);
	commitAll(origin, { "README.md": "hi\n" });
	const cache = join(tempDir(`${label}-cache`), "repo.git");
	git(["clone", "-q", "--bare", origin, cache], origin);
	bareGit(["config", "extensions.worktreeConfig", "true"], cache);
	const at = join(tempDir(`${label}-wt`), "wt");
	bareGit(["worktree", "add", "-q", "-b", "work", at, "main"], cache);
	git(["config", "--worktree", "core.bare", "false"], at);
	return { cache, at, origin };
}

const plain = (path: string, ...args: string[]) => git(["config", "-f", path, ...args], tempDir("cwd"));
const real = (path: string) => realpathSync.native(path).replace(/\\/g, "/").toLowerCase();

test("writes a linked worktree's provenance into its admin dir in the bare cache, readable with plain git config", () => {
	const { cache, at } = cacheWithWorktree("prov-write");
	const written = writeProvenance(at, { purpose: "a test worktree", creator: "codex:job", link: ["pr:owner/repo#1"], removeWhen: "pr merged" });
	assert.equal(real(written.path), real(join(cache, "worktrees", "wt", "nosedive-provenance")));
	assert.equal(written.locked, false);
	assert.deepEqual(written.set, ["created", "purpose", "creator", "removeWhen", "link"]);
	assert.equal(plain(written.path, "provenance.purpose"), "a test worktree");
	assert.equal(plain(written.path, "provenance.creator"), "codex:job");
	assert.ok(!Number.isNaN(Date.parse(plain(written.path, "provenance.created"))));
	assert.equal(existsSync(join(at, "nosedive-provenance")), false);
	assert.equal(git(["status", "--porcelain"], at), "");
	assert.deepEqual(readProvenance(at), { path: written.path, created: plain(written.path, "provenance.created"), purpose: "a test worktree", creator: "codex:job", removeWhen: "pr merged", link: ["pr:owner/repo#1"] });
});

test("a second write keeps what is there and adds only new list values", () => {
	const { at } = cacheWithWorktree("prov-again");
	const first = writeProvenance(at, { purpose: "first", created: "2026-12-01T00:00:00.000Z", link: ["job:1"] });
	const second = writeProvenance(at, { purpose: "second", link: ["job:1", "thread:2"], session: "s-1" });
	assert.deepEqual(second.set, ["session", "link"]);
	const read = readProvenance(at)!;
	assert.equal(read.purpose, "first");
	assert.equal(read.created, "2026-12-01T00:00:00.000Z");
	assert.deepEqual(read.link, ["job:1", "thread:2"]);
	assert.equal(second.path, first.path);
});

test("locks a linked worktree in the same step that records what depends on it, so git refuses to remove it", () => {
	const { cache, at } = cacheWithWorktree("prov-lock");
	const written = writeProvenance(at, { purpose: "runs a scheduled task", dependsOn: ["schtask:mi-tasks"] });
	assert.equal(written.locked, true);
	assert.equal(lockState(at), "runs a scheduled task; see nosedive-provenance");
	const porcelain = bareGit(["worktree", "list", "--porcelain"], cache);
	assert.match(porcelain, /locked runs a scheduled task; see nosedive-provenance/);
	const removed = spawnSync("git", ["--git-dir", cache, "worktree", "remove", at], { encoding: "utf8" });
	assert.notEqual(removed.status, 0);
	assert.ok(existsSync(at));
	// Locked already: a second write leaves the lock as it is.
	assert.equal(writeProvenance(at, { purpose: "x", dependsOn: ["service:other"] }).locked, true);
	assert.deepEqual(readProvenance(at)!.dependsOn, ["schtask:mi-tasks", "service:other"]);
});

test("a main checkout keeps its provenance in its git dir and is never locked", () => {
	const repo = gitRepo("prov-main");
	commitAll(repo, { "a.md": "a\n" });
	const written = writeProvenance(repo, { purpose: "main checkout", dependsOn: ["process:node server.js"] });
	assert.equal(real(written.path), real(join(repo, ".git", "nosedive-provenance")));
	assert.equal(written.locked, false);
	assert.equal(lockState(repo), undefined);
});

test("provenance follows git worktree move, and has none to read before it is written", () => {
	const { cache, at } = cacheWithWorktree("prov-move");
	assert.equal(readProvenance(at), undefined);
	writeProvenance(at, { purpose: "moves" });
	const moved = join(tempDir("prov-moved"), "there");
	bareGit(["worktree", "move", at, moved], cache);
	assert.equal(readProvenance(moved)!.purpose, "moves");
	assert.equal(real(provenancePath(moved)), real(join(cache, "worktrees", "wt", "nosedive-provenance")));
});

test("refuses a purpose or a value that is not one line, writing nothing", () => {
	const { at } = cacheWithWorktree("prov-bad");
	assert.throws(() => writeProvenance(at, { purpose: "" }), /provenance purpose must be one line of text/);
	assert.throws(() => writeProvenance(at, { purpose: "two\nlines" }), /provenance purpose must be one line of text/);
	assert.throws(() => writeProvenance(at, { purpose: "ok", link: ["a\nb"] }), /provenance link must be one line of text/);
	assert.throws(() => writeProvenance(at, { purpose: "ok", created: "not a date" }), /must be an ISO timestamp/);
	assert.throws(() => writeProvenance(at, { purpose: "ok", expires: "2026-02-30" }), /must be an ISO date/);
	assert.equal(readProvenance(at), undefined);
	assert.throws(() => writeProvenance(tempDir("prov-none"), { purpose: "ok" }), /is no git worktree/);
});

test("expired compares the expires date with today", () => {
	assert.equal(expired({ expires: "2026-12-01" }, "2026-12-29"), true);
	assert.equal(expired({ expires: "2026-12-29" }, "2026-12-29"), false);
	assert.equal(expired({}, "2026-12-29"), false);
	assert.equal(expired({ expires: "0" }, "2026-12-29"), false);
});

test("empty, incomplete, malformed and unreadable provenance files need a look", () => {
	const { at } = cacheWithWorktree("prov-incomplete");
	const path = provenancePath(at);
	const created = "created = 2026-12-01T00:00:00.000Z";
	const valid = `[provenance]\n${created}\npurpose = a test\n`;
	for (const content of [
		"", "[provenance]\n" + created, "[provenance]\npurpose = a test",
		valid + "purpose = conflicting\n",
		`[provenance]\n${created}\npurpose = ""\n`,
		`[provenance]\n${created}\npurpose = "two\\nlines"\n`,
		"[provenance]\ncreated = not a date\npurpose = a test\n",
		valid + "expires = 2026-02-30\n",
		valid + "dependsOn =\n",
		valid + "dependsonx = schtask:mi-tasks\n",
		valid + "[include]\npath = missing\n",
		valid + "[broken\n",
	]) {
		writeFileSync(path, content);
		assert.equal(readProvenance(at), undefined, JSON.stringify(content));
	}
	assert.equal(readProvenance(tempDir("prov-not-repo")), undefined);
	const unreadable = cacheWithWorktree("prov-unreadable");
	mkdirSync(provenancePath(unreadable.at));
	assert.equal(readProvenance(unreadable.at), undefined);
});

test("locks a worktree before recording a dependency, even if the write fails", () => {
	const { at } = cacheWithWorktree("prov-write-fails");
	const { path } = writeProvenance(at, { purpose: "runs the tasks" });
	// A stuck git-config lock makes the next config write fail on every platform.
	writeFileSync(path + ".lock", "");
	assert.throws(() => writeProvenance(at, { purpose: "runs the tasks", dependsOn: ["schtask:mi-tasks"] }), /cannot record dependsOn/);
	assert.equal(lockState(at), "runs the tasks; see nosedive-provenance");
	assert.equal(readProvenance(at)!.dependsOn, undefined);
});
