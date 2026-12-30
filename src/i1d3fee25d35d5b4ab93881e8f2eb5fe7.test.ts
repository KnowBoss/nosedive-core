// dock <ref> --branch <branch>
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { commitAll, dockHero, git, ok, run, tempDir } from "../test/harness.ts";
import { readProvenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";

const head = (dir: string) => git(["rev-parse", "HEAD"], dir);

/** A hero with a workspace in its config, and a thread tree of it, detached. */
function detachedTree() {
	const fixture = dockHero();
	commitAll(fixture.hero, { ".nosedive/config.yaml": `${readFileSync(join(fixture.hero, ".nosedive/config.yaml"), "utf8")}workspace: ./workspace\n` });
	const tree = join(tempDir("dock-branch"), "tree");
	git(["worktree", "add", "-q", "--detach", tree], fixture.hero);
	return { ...fixture, tree };
}

test("--branch puts a repo in the workspace on the branch given, starting where origin has it", async () => {
	const { tree, work } = detachedTree();
	const out = ok(await run(["--at", "workspace", "dock", "plain", "--branch", "work/plain"], tree));
	const dir = join(tree, "workspace", "plain");
	assert.match(out, /workspace[\\/]plain: on work\/plain at \w+$/);
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], dir), "work/plain");
	assert.equal(head(dir), work);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], dir), "origin/work/plain");
});

test("--branch starts a branch origin lacks at trunk, and goes only with --at workspace", async () => {
	const { tree, hero, origins, at } = detachedTree();
	ok(await run(["--at", "workspace", "dock", "plain", "--branch", "thread/new"], tree));
	const dir = join(tree, "workspace", "plain");
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], dir), "thread/new");
	assert.equal(head(dir), head(origins.plain));

	const outside = await run(["dock", "plain", "--branch", "thread/new"], hero);
	assert.notEqual(outside.code, 0);
	assert.match(outside.err, /dock --branch puts repos on a branch in the hero's workspace: run it as nosedive --at workspace dock plain --branch thread\/new/);
	assert.equal(existsSync(at("plain")), false);

	const taken = await run(["--at", "workspace", "dock", "docked", "--branch", "bad..name"], tree);
	assert.match(taken.err, /bad\.\.name is no branch name/);
});

test("--branch records the workspace checkout's provenance, naming its branch and repo", async () => {
	const { tree, ids, heroId } = detachedTree();
	const result = await run(["--at", "workspace", "dock", "plain", "--branch", "work/plain"], tree);
	ok(result);
	const recorded = readProvenance(join(tree, "workspace", "plain"))!;
	assert.equal(recorded.purpose, `workspace checkout of plain on work/plain for hero ${heroId}`);
	assert.deepEqual(recorded.link, [`kb:${ids.plain}`]);
	assert.match(result.err, /dock: provenance .*nosedive-provenance: workspace checkout of plain on work\/plain/);
});
