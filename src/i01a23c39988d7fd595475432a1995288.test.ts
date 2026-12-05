// request-worktree
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13354845c7253a55b60bba87285d8 as findKbDoc } from "./i01a13354845c7253a55b60bba87285d8.ts";
import { i01a15baf13e27bd88dc880d4871f2210 as hydrateRepo } from "./i01a15baf13e27bd88dc880d4871f2210.ts";
import {
	i01a23c39988d7fd595475432a1995288 as requestWorktree, listWorktrees, pruneWorktrees, readWorktree, releaseWorktree, worktreeHolds,
} from "./i01a23c39988d7fd595475432a1995288.ts";
import { bareGit, git, gitRepo, registerRepo, tempBridge } from "../test/harness.ts";

const say = { out: () => {}, err: () => {} };
const owner = "a".repeat(64);
const feat = "01a23c39-988d-7fd5-9547-5432a1995288";

/** A bare origin of one commit on main, with a branch `next` beside it. */
function origin(label: string): string {
	const work = gitRepo(`${label}-work`);
	writeFileSync(join(work, "README.md"), "hello\n");
	git(["add", "-A"], work);
	git(["commit", "-qm", "first"], work);
	git(["branch", "next"], work);
	const bare = join(gitRepo(`${label}-origin`), "data.git");
	git(["clone", "-q", "--bare", work, bare], work);
	return bare;
}

function commit(dir: string, message: string) {
	git(["config", "user.name", "Core Test"], dir);
	git(["config", "user.email", "core@example.com"], dir);
	git(["commit", "-q", "--allow-empty", "-m", message], dir);
}

test("makes a worktree of a repo no hero registers, on a branch of its own, and records who asked for it in its own config", () => {
	const remote = origin("worktree-remote");
	const session = requestWorktree(undefined, { repo: remote, owner, feat, config: { "user.name": "Podcast App", "nosedive.podcasts.episode": "42" } }, say);
	assert.match(session.dir, /worktrees[\\/]01[0-9a-f]{6}-/);
	assert.equal(session.branch, `wt/${session.id}`);
	assert.equal(session.base, "main");
	assert.equal(session.owner, owner);
	assert.equal(session.feat, feat);
	assert.ok(Math.abs(session.created - Date.now()) < 60_000, "its age is read from its id");
	assert.deepEqual(session.config, { "user.name": "Podcast App", "nosedive.podcasts.episode": "42" });
	assert.equal(git(["config", "user.name"], session.dir), "Podcast App", "git in it honours its own config");
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], session.dir), "origin/main");
	assert.ok(existsSync(join(session.dir, "README.md")));

	const data = requestWorktree(undefined, { repo: remote, base: "next", parent: session.id, mount: "data", owner }, say);
	assert.equal(data.base, "next");
	assert.equal(data.parent, session.id);
	assert.notEqual(git(["config", "user.name"], data.dir), "Podcast App", "one worktree's config is not another's");

	assert.deepEqual(listWorktrees({ owner }).map((each) => each.id), [session.id, data.id]);
	assert.deepEqual(listWorktrees({ parent: session.id }).map((each) => each.id), [data.id]);
	assert.deepEqual(listWorktrees({ mount: "data", feat }), []);
	assert.deepEqual(readWorktree(data.id), data);
});

test("refuses a token as owner, the keys it owns, keys that change how git reads the repo, and a parent or base that is not there", () => {
	const remote = origin("worktree-refusals");
	const before = listWorktrees().length;
	const refused = (request: Parameters<typeof requestWorktree>[1], pattern: RegExp) => assert.throws(() => requestWorktree(undefined, request, say), pattern);
	refused({ repo: remote, owner: "A".repeat(43) }, /verifier/);
	refused({ repo: remote, config: { "nosedive.owner": owner } }, /own to set/);
	refused({ repo: remote, config: { "core.worktree": "/" } }, /cannot set/);
	refused({ repo: remote, config: { "includeIf.gitdir:/.path": "/x" } }, /cannot set/);
	refused({ repo: remote, config: { "user.name": "two\nlines" } }, /one line/);
	refused({ repo: remote, config: { "not a key": "x" } }, /no git config key/);
	refused({ repo: remote, mount: "Data" }, /mount/);
	refused({ repo: remote, parent: feat }, /no worktree/);
	refused({ repo: remote, base: "gone" }, /no branch gone/);
	refused({ repo: "relative/data.git" }, /needs a hero/);
	assert.equal(listWorktrees().length, before, "a refusal makes nothing");
});

test("a hero's repo doc works too, and the checkouts its cache already serves stay checkouts", async () => {
	const remote = origin("worktree-hero");
	const bridge = await tempBridge("worktree-hero");
	const id = await registerRepo(bridge, "data", remote);
	const hero = findBridge(bridge)!;
	const doc = findKbDoc(hero.reposDir!, id)!;
	const { dir: checkout } = hydrateRepo(hero, doc, say);
	const made = requestWorktree(hero, { repo: doc }, say);
	assert.equal(git(["rev-parse", "--is-bare-repository"], checkout), "false");
	assert.equal(git(["status", "--porcelain"], checkout), "");
	assert.equal(git(["rev-parse", "--is-bare-repository"], made.dir), "false");
	const cache = git(["rev-parse", "--path-format=absolute", "--git-common-dir"], made.dir);
	assert.equal(bareGit(["rev-parse", "--is-bare-repository"], cache), "true");
});

test("release keeps work origin lacks unless forced, and worktrees asked for under it go first; prune releases only old, clean ones", () => {
	const remote = origin("worktree-release");
	const session = requestWorktree(undefined, { repo: remote, owner }, say);
	const data = requestWorktree(undefined, { repo: remote, parent: session.id, mount: "data" }, say);
	assert.throws(() => releaseWorktree(session.id), /asked for under it/);

	writeFileSync(join(data.dir, "listened.txt"), "42\n");
	assert.match(worktreeHolds(data.id)!, /changes/);
	assert.throws(() => releaseWorktree(data.id), /changes it would lose, so it stays/);
	git(["add", "-A"], data.dir);
	commit(data.dir, "listened");
	assert.match(worktreeHolds(data.id)!, /commits origin does not have/);
	git(["push", "-q", "origin", "HEAD:main"], data.dir);
	assert.equal(worktreeHolds(data.id), undefined, "once origin has its commits it holds nothing");
	releaseWorktree(data.id);
	assert.equal(readWorktree(data.id), undefined);
	assert.ok(!existsSync(data.dir));
	const cache = git(["rev-parse", "--path-format=absolute", "--git-common-dir"], session.dir);
	assert.equal(bareGit(["branch", "--list", data.branch], cache), "", "its branch goes with it");

	const dirty = requestWorktree(undefined, { repo: remote }, say);
	writeFileSync(join(dirty.dir, "draft.txt"), "draft\n");
	const early = pruneWorktrees(session.created);
	assert.ok(![session.id, dirty.id].some((id) => early.released.includes(id) || early.kept.some((each) => each.id === id)), "nothing made after its cutoff");
	const pruned = pruneWorktrees(Date.now() + 1000);
	assert.ok(pruned.released.includes(session.id));
	assert.deepEqual(pruned.kept.filter((each) => each.id === dirty.id).map((each) => each.why), [`${dirty.id} has changes it would lose, so it stays`]);
	releaseWorktree(dirty.id, { force: true });
	assert.equal(readWorktree(dirty.id), undefined);
});
