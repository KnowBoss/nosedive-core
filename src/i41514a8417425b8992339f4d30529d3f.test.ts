// plan-drop, +before crud plan; the plan kind's other gate, plan-done's pass --done <plan>, is tested here too, a pass gate having no tests of its own
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { i01a1336a958f71c7beec4db3195c7966 as launch, type Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { kindVersion } from "./i01a1335487e477549d84a6fc2c901bf6.ts";
import { git, ok, type Run, tempBridge } from "../test/harness.ts";
// @ts-expect-error the shared loader is plain JavaScript
import { sourceCape } from "../scripts/source-cape.mjs";

/**
 * Core from source, its plan kind pinned at the commit memo's schema, the same schema, was published at: a hero pins a core kind's
 * schema only once it is on core's origin, and a plan minted in a test must not wait for this branch to be pushed.
 */
const source: Cape = await sourceCape();
const memo = ".nosedive/kinds/01a138b2-b8ea-70da-8613-832fec741f69.md";
const plan = source.kinds.plan as { schema: unknown };
const core: Cape = { ...source, kinds: { ...source.kinds, plan: { ...plan, version: kindVersion(source.repoDir!, memo, plan.schema) } } };

async function run(argv: string[], cwd: string, stdin = ""): Promise<Run> {
	const out: string[] = [];
	const err: string[] = [];
	const code = await launch(argv, { cwd, capes: [core], out: (text) => void out.push(text), err: (text) => void err.push(text), stdin: async () => stdin });
	return { code, out: out.join("\n"), err: err.join("\n") };
}

const OPEN = ["# Ship it", "", "Notes beside the items.", "", "- [x] scoped (read the spec)", "- [ ] agreed", "", "## Build", "", "- [ ] code it", "", "### Tests", "", "- [x] unit (npm test, 9/9)", "- [ ] transcript", ""].join("\n");

/** A hero with one plan minted, its body `body`; returns the hero, the plan's id and its path. */
async function planHero(label: string, body = OPEN) {
	const hero = await tempBridge(label);
	const path = ok(await run(["crud", "core:plan", "ship", "it", "--name", "ship-it"], hero));
	const id = path.replace(/^.*\/|\.md$/g, "");
	ok(await run(["crud", id, "--body", "-"], hero, body));
	return { hero, id, path };
}

const head = (dir: string) => git(["rev-parse", "HEAD"], dir);

test("a plan can be minted and edited while items are open", async () => {
	const { hero, id, path } = await planHero("plan-edit");
	assert.match(readFileSync(join(hero, path), "utf8"), /^kind: plan$[^]*- \[ \] agreed/m);
	ok(await run(["crud", id, "--gist", "ship it soon"], hero));
	ok(await run(["crud", id, "--section", "Later", "-"], hero, "- [ ] one more\n"));
	assert.match(readFileSync(join(hero, path), "utf8"), /gist: "ship it soon"[^]*## Later\n\n- \[ \] one more/);
});

test("pass --done refuses an open plan, listing its open items under their headings, and writes nothing", async () => {
	const { hero, id } = await planHero("plan-done-open");
	const at = head(hero);
	const status = git(["status", "--porcelain"], hero);
	const result = await run(["pass", "--done", id], hero);
	assert.notEqual(result.code, 0);
	assert.match(result.err, /gate plan-done failed, so nothing was written: ship-it is not done: 3 of 5 items open/);
	assert.match(result.err, /\(no section\) 1\/2\n {2}- \[ \] agreed \(line \d+\)\n {2}## Build 0\/1\n {4}- \[ \] code it \(line \d+\)\n {4}### Tests 1\/2\n {6}- \[ \] transcript \(line \d+\)/);
	assert.equal(head(hero), at);
	assert.equal(git(["status", "--porcelain"], hero), status);
});

test("pass --done names each open item by its line in the plan's file", async () => {
	const { hero, id, path } = await planHero("plan-done-lines");
	const lines = readFileSync(join(hero, path), "utf8").split("\n");
	const result = await run(["pass", "--done", id], hero);
	const named = Number(/- \[ \] agreed \(line (\d+)\)/.exec(result.err)![1]);
	assert.equal(lines[named - 1], "- [ ] agreed");
});

test("pass --done passes a plan with every item checked, saying how many, and writes nothing", async () => {
	const { hero, id } = await planHero("plan-done-done", OPEN.replace(/\[ \]/g, "[x]"));
	const at = head(hero);
	const out = ok(await run(["pass", "--done", id], hero));
	assert.match(out, /^done: 5 items checked$/m);
	assert.equal(head(hero), at);
});

test("crud --drop refuses an open plan, naming its open items, and writes nothing", async () => {
	const { hero, id, path } = await planHero("plan-drop-open");
	const at = head(hero);
	const text = readFileSync(join(hero, path), "utf8");
	const result = await run(["crud", "--drop", id], hero);
	assert.notEqual(result.code, 0);
	assert.match(result.err, /plan-drop refused, so nothing was written: ship-it has 3 of 5 items open/);
	assert.match(result.err, /- \[ \] agreed[^]*## Build 0\/1[^]*- \[ \] code it[^]*### Tests 1\/2[^]*- \[ \] transcript/);
	// --sure drops a doc that hangs from nothing, which this plan does, and the gate still refuses it.
	const sure = await run(["crud", "--drop", id, "--sure"], hero);
	assert.match(sure.err, /plan-drop refused, so nothing was written: ship-it has 3 of 5 items open/);
	assert.equal(readFileSync(join(hero, path), "utf8"), text);
	assert.equal(head(hero), at);
});

test("crud --drop drops a plan once every item is checked", async () => {
	const { hero, id, path } = await planHero("plan-drop-done");
	ok(await run(["crud", id, "--body", "-"], hero, OPEN.replace(/\[ \]/g, "[X]")));
	ok(await run(["crud", "--drop", id, "--sure"], hero));
	assert.equal(existsSync(join(hero, path)), false);
});
