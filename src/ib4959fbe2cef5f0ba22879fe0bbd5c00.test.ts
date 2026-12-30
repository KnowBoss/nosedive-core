// pass [<argv>...]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { i01a133548178739398941123114401ad as usageId } from "./i01a133548178739398941123114401ad.ts";
import { i01a1336cb234701bb0338faf5183960c as codeSection } from "./i01a1336cb234701bb0338faf5183960c.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13354845c7253a55b60bba87285d8 as findKbDoc } from "./i01a13354845c7253a55b60bba87285d8.ts";
import { i01a15baf13e27bd88dc880d4871f2210 as hydrateRepo, cachePath, userDir } from "./i01a15baf13e27bd88dc880d4871f2210.ts";
import { i01a2c21bd9a37334bd25ff79773250fb as writeProvenance, provenancePath } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";
import { CANONICAL, bareGit, commitAll, git, gitRepo, greetCapeRepo, ok, registerRepo, run, setCapes, tempBridge, tempDir, kbOf } from "../test/harness.ts";

const ROOT = "01a14b36-0cfd-7521-ae18-bece3dfaa6cf";
const STAMP = "01a14b36-0faa-71c7-bf35-9e1af7f29d0b";
const REFUSE = "01a14b36-1256-7698-beb6-fccd1b91d169";
const idOf = (path: string) => path.replace(/^.*\/|\.md$/g, "");
const rootOf = (repo: string) => readRepoConfig(repo)!.root!;

const STAMP_BLOCK = "/**\n * Stamps the doc.\n *\n * Sets its gist, and adds a Stamp section.\n *\n * @param ctx What the pass gives the gate.\n * @returns Nothing.\n * @nosedive-feat 01a14b36-0cfd-7521-ae18-bece3dfaa6cf\n */\n";

/** A cape of two gates in the stamp sect: one stamps the doc through crud, one refuses when asked to; `blocked` opens the stamp gate's impl with a jsdoc block. */
function stampCapeRepo(blocked = false): string {
	const dir = gitRepo("stamp-cape");
	const gate = (id: string, name: string, text: string, code: string, block = "") => {
		const hex = id.replace(/-/g, "");
		const usage = { id: usageId(text, id), text };
		const doc = { kind: "action" as const, name, gist: name, usages: [usage], top: true, text: "", body: "" };
		return {
			[`kb/${id}.md`]: `---\nkind: action\nid: ${id}\nname: ${name}\ngist: "${name}"\nmeta:\n  usages:\n    - ${text}\n${CANONICAL}---\n${codeSection(`\n# ${name}\n`, doc, `i${hex}`)}`,
			[`src/i${hex}.ts`]: `import { i${usage.id} } from "./i${usage.id}.ts";\n\nexport function i${hex}(call: any) {\n\tif (call.usage === "u${usage.id}") return i${usage.id}(call.gate);\n}\n`,
			[`src/i${usage.id}.ts`]: `${block}export function i${usage.id}(ctx: any) {\n${code}\n}\n`,
		};
	};
	const files: Record<string, string> = {
		".nosedive/config.yaml": `roots:\n  - kb/${ROOT}.md\n`,
		[`kb/${ROOT}.md`]: `---\nkind: cape\nid: ${ROOT}\nname: stamp-cape\n${CANONICAL}---\n`,
		...gate(STAMP, "stamp", "pass --stamp <quid> [--loud]", '\tctx.crud(ctx.doc.id, "gist", ctx.args.loud ? "STAMPED" : "stamped");\n\tctx.crud(ctx.doc.id, "section", { heading: "Stamp", text: `by ${ctx.doc.fm.kind}, with ${Object.keys(ctx.args).join(" and ")}` });\n\tctx.out("stamping");', blocked ? STAMP_BLOCK : ""),
		...gate(REFUSE, "refuse", "pass --stamp <quid> [--refuse]", '\tif (!ctx.args.refuse) return;\n\tctx.mint(ctx.doc.kbDir, { kind: "memo", gist: "minted before refusing" });\n\tthrow new Error("asked to refuse");'),
	};
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(join(dir, dirname(file)), { recursive: true });
		writeFileSync(join(dir, file), text);
	}
	git(["add", "-A"], dir);
	git(["commit", "-qm", "stamp cape"], dir);
	return dir;
}

async function stampBridge(label: string, blocked = false): Promise<{ bridge: string; memo: string; path: string }> {
	const bridge = await tempBridge(label);
	await registerRepo(bridge, "stamp-cape", stampCapeRepo(blocked));
	setCapes(bridge, ["stamp-cape"]);
	ok(await run(["seed"], bridge));
	const path = ok(await run(["crud", "core:memo", "a", "memo"], bridge));
	const memo = idOf(path);
	ok(await run(["crud", memo, "--links", "-"], bridge, `stamp-cape:${STAMP}:\n  rel: stamp.gate\nstamp-cape:${REFUSE}:\n  rel: stamp.gate\n`));
	return { bridge, memo, path };
}

test("passes a doc through those of its gates in one sect with a usage the command line matches, and commits their edits once", async () => {
	const { bridge, memo, path } = await stampBridge("pass-stamp");
	const head = git(["rev-parse", "HEAD"], bridge);
	assert.equal(ok(await run(["pass", "--stamp", memo, "--loud"], bridge)), `stamping\ngate stamp: passed\n${path}`);
	assert.equal(git(["log", "--format=%s", `${head}..HEAD`], bridge), "pass: stamp");
	const text = readFileSync(join(bridge, path), "utf8");
	assert.match(text, /\ngist: "?STAMPED"?\n/);
	assert.match(text, /## Stamp\n\nby memo, with loud\n$/);
});

test("the commit names the feat of the doc passed, and ends with nosedive's co-author once", async () => {
	const { bridge, memo, path } = await stampBridge("pass-feat");
	// What the seed and earlier crud left uncommitted is committed first: git does not update a file that differs from the index.
	git(["add", "-A"], bridge);
	git(["commit", "-qm", "seeded", "--allow-empty"], bridge);
	ok(await run(["crud", findBridge(bridge)!.root!, "--links", "-"], bridge, `${path}: {rel: work.feat}\n`));
	const head = git(["rev-parse", "HEAD"], bridge);
	ok(await run(["pass", "--stamp", memo], bridge));
	assert.equal(git(["log", "--format=%s", `${head}..HEAD`], bridge), `feat(a-memo-${memo.slice(-6)}): pass stamp`);
	assert.equal(git(["log", "-1", "--format=%(trailers:only,unfold)"], bridge).trim(), "Co-Authored-By: nosedive source <noreply@nosedive.dev>");
});

test("a worn cape with no build for this core is listed as not built, not left out", async () => {
	const bridge = await tempBridge("pass-unbuilt");
	await registerRepo(bridge, "stamp-cape", stampCapeRepo());
	setCapes(bridge, ["stamp-cape"]);
	const listed = ok(await run(["pass"], bridge));
	assert.match(listed, /\nstamp-cape\n {2}not built: run `nosedive seed`, until then its gates are missing/);
	const refused = await run(["pass", "--stamp", "01a14b36-0000-7000-8000-000000000000"], bridge);
	assert.match(refused.err, /no gate usage matches[^]*stamp-cape\n {2}not built/);
});

test("fails fast, and writes nothing when a gate fails", async () => {
	const { bridge, memo, path } = await stampBridge("pass-refuse");
	const before = readFileSync(join(bridge, path), "utf8");
	const head = git(["rev-parse", "HEAD"], bridge);
	const status = git(["status", "--porcelain"], bridge);
	const refused = await run(["pass", "--stamp", memo, "--refuse"], bridge);
	assert.equal(refused.code, 1);
	assert.match(refused.err, /gate refuse failed, so nothing was written: asked to refuse/);
	assert.equal(readFileSync(join(bridge, path), "utf8"), before);
	assert.equal(git(["rev-parse", "HEAD"], bridge), head);
	assert.equal(git(["status", "--porcelain"], bridge), status, "the doc the gate minted is gone, from the index too");
});

test("lists its gates' usages, and refuses argv none matches or a doc that links no gate in the sect", async () => {
	const { bridge, memo } = await stampBridge("pass-usages");
	const help = ok(await run(["pass", "--help"], bridge));
	// Core's gates sit under the kinds that link them; the stamp gates, linked by the doc alone, under any doc, last.
	assert.match(help, /\n\ncore:cape\n {2}pass --attach-cape <cape>\n[^]*\n {2}pass --test <cape>\n {4}Runs a cape's tests\.\n\ncore:repo\n {2}pass --attach-cape <cape>\n[^]*\n\nany doc\n {2}pass --stamp <quid> \[--loud\]\n {2}pass --stamp <quid> \[--refuse\]\n\nnosedive pass --help --more for each usage's attributes and hash\.$/);
	assert.equal(ok(await run(["pass"], bridge)), help);
	assert.match((await run(["pass", "--stamp", memo, "--quiet"], bridge)).err, /no gate usage matches `pass --stamp \S+ --quiet`; usages:\n[^]*\n\nany doc\n {2}pass --stamp/);
	const other = idOf(ok(await run(["crud", "core:memo", "other"], bridge)));
	assert.match((await run(["pass", "--stamp", other], bridge)).err, /other-\w{6} links no stamp\.gate, nor does its kind \S+:memo/);
});

test("a cape's root passes its kind's test gate, which runs its tests, once even when its root links it too", async () => {
	const bridge = await tempBridge("pass-test");
	const checkout = join(bridge, "workspace", "greet-cape");
	git(["clone", "-q", greetCapeRepo({ gated: true }), checkout], bridge);
	const out = ok(await run(["pass", "--test", rootOf(checkout)], bridge));
	assert.match(out, /✔ greet <who>[\s\S]*\ngate cape-tests-pass: passed$/);
	assert.equal(out.match(/gate cape-tests-pass: passed/g)!.length, 1);

	const failing = join(bridge, "workspace", "failing-cape");
	git(["clone", "-q", greetCapeRepo({ failing: true, name: "failing-cape" }), failing], bridge);
	const failed = await run(["pass", "--test", rootOf(failing)], bridge);
	assert.equal(failed.code, 1);
	assert.match(failed.err, /gate cape-tests-pass failed, so nothing was written: the tests of failing-cape failed/);
});

test("a local cape's tests run by its path, not the hero's", async () => {
	const hero = await tempBridge("pass-test-local");
	ok(await run(["--at", "capes/greet", "seed", "--root-kind", "cape"], hero));
	const fixture = greetCapeRepo();
	for (const dir of ["kb", "src"]) cpSync(join(fixture, dir), join(hero, "capes", "greet", dir), { recursive: true });
	git(["add", "-A"], hero);
	git(["commit", "-qm", "greet"], hero);
	assert.match(ok(await run(["pass", "--test", "capes/greet"], hero)), /✔ greet <who>[\s\S]*\ngate cape-tests-pass: passed$/);
});

test("lists a gate under each kind that links it, by the kind's spelling, and under no other group", async () => {
	const { bridge } = await stampBridge("pass-groups");
	const kind = idOf(ok(await run(["crud", "core:kind", "a thing", "--name", "thing", "--meta", "-"], bridge, "schema:\n  type: object\n  additionalProperties: true\n")));
	ok(await run(["crud", kind, "--links", "-"], bridge, `stamp-cape:${STAMP}:\n  rel: stamp.gate\n`));
	const groups = ok(await run(["pass", "--help"], bridge)).split("\n\n");
	assert.equal(groups.pop(), "nosedive pass --help --more for each usage's attributes and hash.");
	assert.deepEqual(groups.slice(1).map((group) => group.split("\n")[0]), ["core:cape", "core:repo", "thing", "any doc"], "kinds by name, each once, then any doc");
	assert.equal(groups.at(-2), "thing\n  pass --stamp <quid> [--loud]");
	assert.equal(groups.at(-1), "any doc\n  pass --stamp <quid> [--refuse]");
});

test("a gate linked as <repo id>:kb/<gate>.md is that gate, not the repo", async () => {
	const bridge = await tempBridge("pass-repo-keyed");
	const repo = await registerRepo(bridge, "stamp-cape", stampCapeRepo());
	setCapes(bridge, ["stamp-cape"]);
	ok(await run(["seed"], bridge));
	const kind = idOf(ok(await run(["crud", "core:kind", "a thing", "--name", "thing", "--meta", "-"], bridge, "schema:\n  type: object\n  additionalProperties: true\n")));
	ok(await run(["crud", kind, "--links", "-"], bridge, `${repo}:kb/${STAMP}.md:\n  rel: stamp.gate\n`));
	assert.match(ok(await run(["pass", "--help"], bridge)), /\n\nthing\n {2}pass --stamp <quid> \[--loud\]/);
	const path = ok(await run(["crud", "thing", "a", "thing"], bridge));
	assert.match(ok(await run(["pass", "--stamp", idOf(path)], bridge)), /\ngate stamp: passed\n/);
});

test("--help shows each gate's summary, --help --more its attributes and hash, and --help --more u<hash> the block of one gate", async () => {
	const { bridge } = await stampBridge("pass-usage-blocks", true);
	const help = ok(await run(["pass", "--help"], bridge));
	assert.match(help, /\nany doc\n {2}pass --stamp <quid> \[--loud\]\n {4}Stamps the doc\.\n {2}pass --stamp <quid> \[--refuse\]\n\nnosedive pass --help --more for each usage's attributes and hash\.$/);
	const more = ok(await run(["pass", "--help", "--more"], bridge));
	assert.match(more, /\n {2}pass --stamp <quid> \[--loud\]\n {4}Stamps the doc\.\n {4}feat: 01a14b36-0cfd-7521-ae18-bece3dfaa6cf\n {4}hash: u[0-9a-f]{8}\n {2}pass --stamp <quid> \[--refuse\]\n {4}hash: u[0-9a-f]{8}\n/);
	assert.match(more, /\n {2}pass --test <cape>\n {4}Runs a cape's tests\.\n {4}feat: [0-9a-f-]{36}\n {4}hash: ue912ca03\n/, "core's own gates too");
	assert.match(more, /^Passes a doc through the gates[^]*\n\nBehaviour that belongs to a kind lives in gates[^]*\n\nnosedive pass --help --more <u-hash> prints the rest of a usage's block\.$/, "then pass's ## Usage section");

	const hash = /pass --stamp <quid> \[--loud\]\n {4}Stamps the doc\.\n {4}feat: \S+\n {4}hash: (u[0-9a-f]{8})/.exec(more)![1]!;
	assert.equal(
		ok(await run(["pass", "--help", "--more", hash.slice(0, 5)], bridge)),
		[
			"pass --stamp <quid> [--loud]",
			`hash: ${hash}`,
			"",
			"Stamps the doc.",
			"",
			"Sets its gist, and adds a Stamp section.",
			"",
			"Params",
			"  ctx  What the pass gives the gate.",
			"",
			"Returns",
			"  Nothing.",
			"",
			"feat: 01a14b36-0cfd-7521-ae18-bece3dfaa6cf",
		].join("\n"),
	);
	// The pilot's example: what a core gate does.
	assert.match(ok(await run(["pass", "--help", "--more", "ue912ca03"], bridge)), /^pass --test <cape>\nhash: ue912ca03\n\nRuns a cape's tests\.\n\nRuns the tests of the repo holding the cape's root[^]*\n\nParams\n {2}ctx {2}[^\n]*\n\nReturns\n {2}[^\n]*\n\nfeat: /);
	// A gate with no block says so, and shows the gist of the doc that declares it.
	const refuse = /pass --stamp <quid> \[--refuse\]\n {4}hash: (u[0-9a-f]{8})/.exec(more)![1]!;
	assert.equal(ok(await run(["pass", "--help", "--more", refuse], bridge)), `pass --stamp <quid> [--refuse]\nhash: ${refuse}\n\nrefuse\n\nIts impl file has no jsdoc block.`);
	assert.match((await run(["pass", "--help", "--more", "u0000"], bridge)).err, /^nosedive: no usage of pass has a hash starting u0000; its usages:\n {2}u[0-9a-f]{8} {2}pass --test <cape>\n[^]*\n {2}u[0-9a-f]{8} {2}pass --stamp <quid> \[--refuse\]$/);
	assert.match((await run(["pass", "--help", "--more", "ue91"], bridge)).err, /takes one usage hash, u and at least 4 hex digits/);
});

const HEAR_ROOT = "01a1cdd2-4f93-752f-8351-ad2d3ba6b4b3";
const HEAR_IDS = ["01a1cdd2-4f95-769b-bbf2-ae29bb558dcc", "01a1cdd2-4f96-77e5-9c94-f423f041cfa8", "01a1cdd2-4f97-726a-aea0-a877cc30153f"];
const HEAR_USAGE = "pass --hear <quid> [--idle] [--boom] [--refuse]";

/** A cape of three gates in the hear sect, A, B and C, each asking `committed` for a fn that prints its letter; B's throws on `--boom`, C refuses on `--refuse` once it has asked, and none edits on `--idle`. */
function hearCapeRepo(): string {
	const dir = gitRepo("hear-cape");
	const codes = [
		'\tif (!ctx.args.idle) ctx.crud(ctx.doc.id, "gist", "heard");\n\tctx.committed((commits: any[]) => ctx.out(`A ${commits.map((c) => `${c.sha} ${c.repoDir}`).join(" | ")}`));',
		'\tctx.committed(() => {\n\t\tif (ctx.args.boom) throw new Error("B blew");\n\t\tctx.out("B");\n\t});',
		'\tctx.committed(() => ctx.out("C"));\n\tif (ctx.args.refuse) throw new Error("C refused");',
	];
	const files: Record<string, string> = {
		".nosedive/config.yaml": `roots:\n  - kb/${HEAR_ROOT}.md\n`,
		[`kb/${HEAR_ROOT}.md`]: `---\nkind: cape\nid: ${HEAR_ROOT}\nname: hear-cape\n${CANONICAL}---\n`,
	};
	HEAR_IDS.forEach((id, at) => {
		const name = `hear-${"abc"[at]}`;
		const hex = id.replace(/-/g, "");
		const usage = { id: usageId(HEAR_USAGE, id), text: HEAR_USAGE };
		const doc = { kind: "action" as const, name, gist: name, usages: [usage], top: true, text: "", body: "" };
		files[`kb/${id}.md`] = `---\nkind: action\nid: ${id}\nname: ${name}\ngist: "${name}"\nmeta:\n  usages:\n    - ${HEAR_USAGE}\n${CANONICAL}---\n${codeSection(`\n# ${name}\n`, doc, `i${hex}`)}`;
		files[`src/i${hex}.ts`] = `import { i${usage.id} } from "./i${usage.id}.ts";\n\nexport function i${hex}(call: any) {\n\tif (call.usage === "u${usage.id}") return i${usage.id}(call.gate);\n}\n`;
		files[`src/i${usage.id}.ts`] = `export function i${usage.id}(ctx: any) {\n${codes[at]}\n}\n`;
	});
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(join(dir, dirname(file)), { recursive: true });
		writeFileSync(join(dir, file), text);
	}
	git(["add", "-A"], dir);
	git(["commit", "-qm", "hear cape"], dir);
	return dir;
}

async function hearBridge(label: string): Promise<{ bridge: string; memo: string; path: string }> {
	const bridge = await tempBridge(label);
	await registerRepo(bridge, "hear-cape", hearCapeRepo());
	setCapes(bridge, ["hear-cape"]);
	ok(await run(["seed"], bridge));
	const path = ok(await run(["crud", "core:memo", "a", "memo"], bridge));
	const memo = idOf(path);
	ok(await run(["crud", memo, "--links", "-"], bridge, HEAR_IDS.map((id) => `hear-cape:${id}:\n  rel: hear.gate\n`).join("")));
	return { bridge, memo, path };
}

test("a gate's committed fns are called in the order asked, once the commit is made, with its repo and sha", async () => {
	const { bridge, memo, path } = await hearBridge("pass-committed");
	const head = git(["rev-parse", "HEAD"], bridge);
	const out = ok(await run(["pass", "--hear", memo], bridge));
	const sha = git(["rev-parse", "HEAD"], bridge);
	assert.notEqual(sha, head);
	const lines = out.split("\n");
	assert.deepEqual(lines.slice(0, 4), ["gate hear-a: passed", "gate hear-b: passed", "gate hear-c: passed", path], "the commit is printed before the fns run");
	assert.match(lines[4]!, new RegExp(`^A ${sha} `));
	assert.deepEqual(lines.slice(5), ["B", "C"]);
	const repoDir = lines[4]!.slice(`A ${sha} `.length);
	assert.equal(git(["rev-parse", "--show-toplevel"], repoDir), git(["rev-parse", "--show-toplevel"], bridge));
	assert.equal(lines[4]!.split(" | ").length, 1, "one commit for one repo");
});

test("committed fns are not called when a later gate fails", async () => {
	const { bridge, memo } = await hearBridge("pass-committed-refused");
	const head = git(["rev-parse", "HEAD"], bridge);
	const refused = await run(["pass", "--hear", memo, "--refuse"], bridge);
	assert.equal(refused.code, 1);
	assert.match(refused.err, /gate hear-c failed, so nothing was written: C refused/);
	assert.equal(refused.out, "gate hear-a: passed\ngate hear-b: passed");
	assert.equal(git(["rev-parse", "HEAD"], bridge), head);
});

test("committed fns are not called when the pass commits nothing", async () => {
	const { bridge, memo } = await hearBridge("pass-committed-idle");
	const head = git(["rev-parse", "HEAD"], bridge);
	const idle = await run(["pass", "--hear", memo, "--idle"], bridge);
	assert.equal(idle.code, 0);
	assert.equal(idle.out, "gate hear-a: passed\ngate hear-b: passed\ngate hear-c: passed");
	assert.equal(git(["rev-parse", "HEAD"], bridge), head);
});

test("a committed fn that throws leaves the commit, fails the pass on stderr, and the next fn still runs", async () => {
	const { bridge, memo, path } = await hearBridge("pass-committed-throws");
	const head = git(["rev-parse", "HEAD"], bridge);
	const failed = await run(["pass", "--hear", memo, "--boom"], bridge);
	const sha = git(["rev-parse", "HEAD"], bridge);
	assert.notEqual(sha, head, "the commit stays");
	assert.equal(failed.code, 1);
	const lines = failed.out.split("\n");
	assert.deepEqual([...lines.slice(0, 4), lines[5]], ["gate hear-a: passed", "gate hear-b: passed", "gate hear-c: passed", path, "C"]);
	assert.match(lines[4]!, new RegExp(`^A ${sha} `));
	assert.equal(lines.length, 6, "B printed nothing");
	assert.match(failed.err, /^nosedive: .*B blew/);
});

/** A bare cache with three linked worktrees: one recorded and locked, one recorded and expired, one with no provenance. */
async function provenanceCache(legacy = false) {
	const origin = gitRepo("prov-list-origin");
	commitAll(origin, { "README.md": "hi\n" });
	const bridge = await tempBridge("prov-list-hero");
	const repo = await registerRepo(bridge, "subject-repo", relative(bridge, origin));
	git(["add", "-A"], bridge);
	git(["commit", "-qm", "register subject repo"], bridge);
	const bare = legacy ? join(userDir(), "cache", `${repo}.git`) : cachePath(origin);
	mkdirSync(dirname(bare), { recursive: true });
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
	return { bridge, repo, bare, kept, old, bare1 };
}

test("lists each worktree of a bare cache with its provenance and lock, marking expired and the ones that need a look", async () => {
	const { bridge, repo, kept, old, bare1 } = await provenanceCache();
	const result = await run(["pass", "--worktree-audit", repo], bridge);
	assert.equal(result.code, 1, "an unrecorded worktree fails the gate");
	const out = result.out;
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

test("checks a legacy cache without moving it and flags an unlocked dependency", async () => {
	const { bridge, repo, kept, bare, bare1 } = await provenanceCache(true);
	writeProvenance(bare1, { purpose: "recorded now" });
	bareGit(["worktree", "unlock", kept], bare);
	const res = await run(["pass", "--worktree-audit", repo], bridge);
	assert.equal(res.code, 1);
	const out = res.out;
	assert.match(out, /dependsOn: schtask:mi-tasks\n  not locked, though something depends on it: lock it/);
	assert.match(out, /3 worktrees: 3 with provenance, 0 need a look, 1 expired$/);
	assert.match(res.err, /unlocked/);
	assert.ok(existsSync(bare), "the legacy cache was not moved");
});

test("refuses an unhydrated repo without making a cache or changing the doc", async () => {
	const bridge = await tempBridge("prov-no-cache");
	const origin = join(tempDir("prov-list-none"), "does-not-exist");
	const repo = await registerRepo(bridge, "uncached", origin);
	git(["add", "-A"], bridge);
	git(["commit", "-qm", "register uncached repo"], bridge);
	const before = git(["rev-parse", "HEAD"], bridge);
	const result = await run(["pass", "--worktree-audit", repo], bridge);
	assert.equal(result.code, 1);
	assert.match(result.err, /no local cache/);
	assert.equal(existsSync(cachePath(origin)), false);
	assert.equal(git(["rev-parse", "HEAD"], bridge), before);
});

test("lists incomplete or malformed provenance as needs-a-look without dropping other records", async () => {
	const { bridge, repo, kept, bare1 } = await provenanceCache();
	writeFileSync(provenancePath(bare1), "[provenance]\ncreated = 2026-12-01T00:00:00.000Z\n");
	const runList = async () => {
		const r = await run(["pass", "--worktree-audit", repo], bridge);
		assert.equal(r.code, 1);
		return r.out;
	};
	let out = await runList();
	assert.match(out, /\(bare1\)\n  needs a look: no valid provenance/);
	assert.match(out, /3 worktrees: 2 with provenance, 1 need a look, 1 expired$/);
	writeFileSync(provenancePath(kept), "[broken\n");
	out = await runList();
	assert.match(out, /\(kept\) locked: runs the tasks; see nosedive-provenance\n  needs a look: no valid provenance/);
	assert.match(out, /3 worktrees: 1 with provenance, 2 need a look, 1 expired$/);
});

test("worktree-audit is the repo gate, not a top-level command, and passes read-only with all worktrees recorded", async () => {
	const { bridge, repo, bare1 } = await provenanceCache();
	writeProvenance(bare1, { purpose: "recorded now" });
	const before = git(["rev-parse", "HEAD"], bridge);
	const help = ok(await run(["--help"], bridge));
	assert.doesNotMatch(help, /^\s+(?:provenance|worktree-audit)\s/m);
	const passHelp = ok(await run(["pass", "--help"], bridge));
	assert.match(passHelp, /^(?:core:)?repo\n[\s\S]*?pass --worktree-audit <repo>/m);
	assert.doesNotMatch(passHelp, /pass --check-provenance <repo>/);
	const hash = "u" + usageId("pass --worktree-audit <repo>", "01a2c21b-edfe-71f6-a817-8c57873b04a6").slice(0, 8);
	const usageHelp = ok(await run(["pass", "--help", "--more", hash], bridge));
	assert.ok(usageHelp.startsWith(`pass --worktree-audit <repo>\nhash: ${hash}\n`));
	const report = ok(await run(["pass", "--worktree-audit", repo], bridge));
	assert.match(report, /3 worktrees: 3 with provenance, 0 need a look, 1 expired/);
	assert.match(report, /gate worktree-audit: passed/);
	assert.equal(git(["rev-parse", "HEAD"], bridge), before);
	assert.equal(git(["status", "--porcelain"], bridge), "");
	const old = await run(["pass", "--check-provenance", repo], bridge);
	assert.equal(old.code, 1);
	assert.match(old.err, /no gate usage matches `pass --check-provenance /);
	assert.notEqual((await run(["provenance"], bridge)).code, 0);
	assert.notEqual((await run(["worktree-audit"], bridge)).code, 0);
});
