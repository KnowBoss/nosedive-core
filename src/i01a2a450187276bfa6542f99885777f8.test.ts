// check-commit-subjects
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import type { Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a2a450187276bfa6542f99885777f8 as checkPushedRef, branchMatches, checkCommitSubjects, subjectsConfig } from "./i01a2a450187276bfa6542f99885777f8.ts";
// @ts-expect-error the shared loader is plain JavaScript
import { repoDir, sourceCape } from "../scripts/source-cape.mjs";
import { git, ok, run, subjectsHero, tempDir, wearDeclaringCape } from "../test/harness.ts";

const core: Cape = await sourceCape();
const ON = '  check: mechanical\n  branches: ["nosedive/*"]\n';
const BRANCH = "nosedive/some-hero/feat/some-feat";

/** The verdict on the hero's commits after `base`, pushed to `branch` (a branch name, `null` for a tag, `undefined` for unknown). */
function verdict(dir: string, base: string, branch: string | null | undefined = BRANCH) {
	return checkPushedRef({ repoDir: dir, ref: typeof branch === "string" ? `refs/heads/${branch}` : "refs/tags/v1", head: git(["rev-parse", "HEAD"], dir), exclude: [base], branch, remote: "origin", core });
}

test("off by default: whatever the branch, only crud: subjects are refused, all in one message", async () => {
	const { dir, base, change } = await subjectsHero("subjects-off");
	change("feat(any): a script", { "scripts/x.sh": "x\n" });
	const crud = change("crud: section", { "README.md": "readme\n" });
	const result = await verdict(dir, base);
	assert.equal(result.mode, "crud");
	assert.equal(result.why, "commit-subjects.check is not mechanical in the hero's config");
	assert.deepEqual(result.refusals, [`push to refs/heads/${BRANCH} blocked by crud: commit subjects:\n${crud} crud: section\nRewrite them as feat(<name>): <commit-gist> before pushing.`]);
});

test("on a matched branch, refuses a mismatched, a spanning and a bookkeeping subject, naming the right one, and passes the rest", async () => {
	const { dir, base, change } = await subjectsHero("subjects-on", ON);
	change("root(hero): the readme", { "README.md": "readme\n" });
	const wrong = change("feat(x): a script", { "scripts/x.sh": "x\n" });
	const spans = change("misc: both", { ".nosedive/notes.txt": "n\n", "scripts/y.sh": "y\n" });
	const crud = change("crud: section", { "scripts/z.sh": "z\n" });
	const seed = change("seed: set up", {});
	const pass = change("pass(gate): checked", {});
	change("misc: another script", { "scripts/w.sh": "w\n" });
	change("agents: say how", { "AGENTS.md": "# agents\n" });
	const result = await verdict(dir, base);
	assert.equal(result.mode, "mechanical");
	assert.equal(result.commits, 8);
	const ref = `refs/heads/${BRANCH}`;
	assert.deepEqual(result.refusals, [
		`push to ${ref} blocked: ${wrong} "feat(x): a script" should be "misc: ..." (touches scripts/x.sh)`,
		`push to ${ref} blocked: ${spans} spans buckets root(hero), misc (.nosedive/notes.txt, scripts/y.sh); split it into one commit per bucket`,
		`push to ${ref} blocked: ${crud} "crud: section" is bookkeeping; fold it into a bucket commit`,
		`push to ${ref} blocked: ${seed} "seed: set up" is bookkeeping; fold it into a bucket commit`,
		`push to ${ref} blocked: ${pass} "pass(gate): checked" is bookkeeping; fold it into a bucket commit`,
	]);
});

test("the trunk, an unmatched branch and a tag keep the crud: check alone; a branch it cannot tell is checked", async () => {
	const { dir, base, change } = await subjectsHero("subjects-where", '  check: mechanical\n  branches: ["nosedive/*", "*"]\n');
	change("feat(x): a script", { "scripts/x.sh": "x\n" });
	assert.equal((await verdict(dir, base, "main")).why, "main is the trunk");
	assert.equal((await verdict(dir, base, null)).why, "refs/tags/v1 is no branch");
	for (const branch of ["main", null]) assert.deepEqual((await verdict(dir, base, branch)).refusals, []);
	assert.equal((await verdict(dir, base, "other")).mode, "mechanical", "* matches any branch but the trunk");
	assert.equal((await verdict(dir, base, undefined)).mode, "mechanical");
	const only = await subjectsHero("subjects-unmatched", ON);
	only.change("feat(x): a script", { "scripts/x.sh": "x\n" });
	const unmatched = await verdict(only.dir, only.base, "work/x");
	assert.deepEqual([unmatched.mode, unmatched.why, unmatched.refusals], ["crud", "work/x matches none of commit-subjects.branches (nosedive/*)", []]);
});

test("branch globs match as git branch --list does: * crosses slashes, ? is one character, [...] a set", () => {
	assert.ok(branchMatches("nosedive/019f/feat/x", "nosedive/*"));
	assert.ok(!branchMatches("nosedives/x", "nosedive/*"));
	assert.ok(branchMatches("release-7", "release-?"));
	assert.ok(!branchMatches("release-17", "release-?"));
	assert.ok(branchMatches("bx", "[ab]x") && !branchMatches("cx", "[ab]x") && branchMatches("cx", "[!ab]x"));
	assert.ok(branchMatches("a.b+c", "a.b+c") && !branchMatches("aXb+c", "a.b+c"), "other characters are literal");
});

test("reads the config strictly once it names commit-subjects, and a config that does not parse turns nothing on", () => {
	assert.deepEqual(subjectsConfig(undefined, "c"), { check: "off", branches: [] });
	assert.deepEqual(subjectsConfig("id: x\n", "c"), { check: "off", branches: [] });
	assert.deepEqual(subjectsConfig("a: [\n", "c"), { check: "off", branches: [] });
	assert.deepEqual(subjectsConfig(`commit-subjects:\n${ON}`, "c"), { check: "mechanical", branches: ["nosedive/*"] });
	assert.throws(() => subjectsConfig("commit-subjects: on\n", "c"), /^Error: c: commit-subjects is a mapping/);
	assert.throws(() => subjectsConfig("commit-subjects:\n  check: strict\n", "c"), /commit-subjects.check is mechanical or off, not "strict"/);
	assert.throws(() => subjectsConfig("commit-subjects:\n  check: mechanical\n", "c"), /commit-subjects.branches lists the branch globs it applies to/);
	assert.throws(() => subjectsConfig("commit-subjects:\n  check: mechanical\n  branches: nosedive/*\n", "c"), /commit-subjects.branches is a list of branch globs/);
});

test("a worn cape's file names are buckets, its fix hints end core's refusals, and its gates run after core's checks", async () => {
	const { dir, change } = await subjectsHero("subjects-cape", ON);
	await wearDeclaringCape(dir, "test-cape", {
		buckets: { "NOTES.md": "notes" },
		fix: ["the test cape's fixer rewrites them"],
		prePush: [
			{ name: "passes", command: 'node -e "process.exit(0)"', timeout: 30 },
			{ name: "refuses", command: `node -e "console.error('the test gate says no'); process.exit(4)"`, timeout: 30 },
		],
	});
	const base = git(["rev-parse", "HEAD"], dir);
	change("notes: jot", { "efforts/NOTES.md": "n\n" });
	const wrong = change("misc: jot", { "NOTES.md": "n\n" });
	const ref = `refs/heads/${BRANCH}`;
	assert.deepEqual((await verdict(dir, base)).refusals, [
		`push to ${ref} blocked: ${wrong} "misc: jot" should be "notes: ..." (touches NOTES.md)\nFix: the test cape's fixer rewrites them`,
		`push to ${ref} blocked by the test-cape cape's pre-push gate refuses (exit 4):\nthe test gate says no`,
	]);
});

test("a worn cape that is not built refuses: what it declares cannot be known, so nothing is skipped silently", async () => {
	const { dir, change } = await subjectsHero("subjects-unbuilt", ON);
	await wearDeclaringCape(dir, "unbuilt-cape");
	const base = git(["rev-parse", "HEAD"], dir);
	change("misc: a script", { "scripts/x.sh": "x\n" });
	assert.deepEqual((await verdict(dir, base)).refusals, [`push to refs/heads/${BRANCH} blocked: the unbuilt-cape cape is worn but not built, so the buckets and pre-push gates it declares are unknown: run \`nosedive seed\``]);
});

test("the seeded hook checks only matched branches once the hero turns the check on, with every refusal, and lets the rest through", async () => {
	const push = (dir: string, ...refs: string[]) => spawnSync("git", ["push", "origin", ...refs], { cwd: dir, encoding: "utf8" });
	// Off by default: a mismatched subject goes out on any branch.
	const off = await subjectsHero("subjects-hook-off");
	off.change("feat(x): a script", { "scripts/x.sh": "x\n" });
	assert.equal(push(off.dir, `HEAD:refs/heads/${BRANCH}`).status, 0);

	const { dir, change } = await subjectsHero("subjects-hook-on", ON);
	await wearDeclaringCape(dir, "test-cape", { fix: ["the test cape's fixer rewrites them"], prePush: [{ name: "verbatim", command: `node -e "console.error('  gate text, kept as it is'); process.exit(process.env.NOSEDIVE_PUSH_REF.endsWith('/bad') ? 1 : 0)"`, timeout: 30 }] });
	const wrong = change("feat(x): a script", { "scripts/x.sh": "x\n" });
	const crud = change("crud: section", {});
	const blocked = push(dir, "HEAD:refs/heads/nosedive/h/feat/bad");
	assert.equal(blocked.status, 1, blocked.stderr);
	assert.ok(blocked.stderr.includes([
		`nosedive: push to refs/heads/nosedive/h/feat/bad blocked: ${wrong} "feat(x): a script" should be "misc: ..." (touches scripts/x.sh)`,
		"Fix: the test cape's fixer rewrites them",
		`push to refs/heads/nosedive/h/feat/bad blocked: ${crud} "crud: section" is bookkeeping; fold it into a bucket commit`,
		"Fix: the test cape's fixer rewrites them",
		"push to refs/heads/nosedive/h/feat/bad blocked by the test-cape cape's pre-push gate verbatim (exit 1):",
		"  gate text, kept as it is",
	].join("\n")), blocked.stderr);
	// An unmatched branch keeps the crud: check alone.
	const work = push(dir, "HEAD:refs/heads/work/x");
	assert.equal(work.status, 1);
	assert.match(work.stderr, /blocked by crud: commit subjects:/);
	assert.doesNotMatch(work.stderr, /should be|gate/);
	// Rewritten into bucket commits, the branch goes out, and the gate passes.
	git(["reset", "-q", "--hard", "HEAD~2"], dir);
	change("misc: a script", { "scripts/x.sh": "x\n" });
	const good = push(dir, "HEAD:refs/heads/nosedive/h/feat/good");
	assert.equal(good.status, 0, good.stderr);
	// What is published already is never checked again: a later push checks only its own commits.
	change("misc: another", { "scripts/y.sh": "y\n" });
	assert.equal(push(dir, "HEAD:refs/heads/nosedive/h/feat/good").status, 0);
});

test("checkCommitSubjects checks a range: every refusal in it, or how many passed and which check ran", async () => {
	const { dir, change } = await subjectsHero("subjects-range", ON);
	git(["checkout", "-q", "-b", "nosedive/h/feat/x"], dir);
	change("misc: a script", { "scripts/x.sh": "x\n" });
	change("root(hero): the readme", { "README.md": "r\n" });
	assert.deepEqual(await checkCommitSubjects({ dir, base: "main", head: "HEAD", core }), { mode: "mechanical", why: "nosedive/h/feat/x matches commit-subjects.branches", commits: 2, refusals: [] });
	const one = change("feat(x): a script", { "scripts/y.sh": "y\n" });
	const two = change("crud: section", { "README.md": "s\n" });
	assert.deepEqual((await checkCommitSubjects({ dir, base: "main", head: "HEAD", core })).refusals, [
		`push to refs/heads/nosedive/h/feat/x blocked: ${one} "feat(x): a script" should be "misc: ..." (touches scripts/y.sh)`,
		`push to refs/heads/nosedive/h/feat/x blocked: ${two} "crud: section" is bookkeeping; fold it into a bucket commit`,
	]);
});

test("checkCommitSubjects matches branch, else the branch the head names, remote-tracking ones less their remote; a bare commit is checked", async () => {
	const { dir, change } = await subjectsHero("subjects-range-branch", ON);
	change("feat(x): a script", { "scripts/x.sh": "x\n" });
	const head = git(["rev-parse", "HEAD"], dir);
	const check = (base: string, at: string, branch?: string | null) => checkCommitSubjects({ dir, base, head: at, ...(branch === undefined ? {} : { branch }), core });
	assert.equal((await check("origin/main", "main")).why, "main is the trunk");
	assert.match((await check("origin/main", "HEAD", "work/x")).why, /work\/x matches none of commit-subjects.branches/);
	assert.equal((await check("origin/main", "HEAD", null)).mode, "crud", "null is no branch");
	for (const [at, branch] of [["HEAD", "nosedive/h/feat/x"], [head, undefined]] as const) {
		assert.match((await check("origin/main", at, branch)).refusals.join("\n"), /should be "misc: \.\.\."/, at);
	}
	git(["-c", "core.hooksPath=.git/hooks", "push", "-q", "origin", "HEAD:refs/heads/nosedive/h/feat/pushed"], dir);
	const tracked = await check("origin/main", "origin/nosedive/h/feat/pushed");
	assert.match(tracked.refusals[0] ?? "", /^push to refs\/heads\/nosedive\/h\/feat\/pushed blocked: /, "a commit pushed past the hook (as with --no-verify) is caught");
});

test("checkCommitSubjects with the check off passes and says so, refusing only crud: subjects", async () => {
	const { dir, change } = await subjectsHero("subjects-range-off");
	change("feat(x): a script", { "scripts/x.sh": "x\n" });
	const passed = await checkCommitSubjects({ dir, base: "origin/main", head: "HEAD", branch: "nosedive/h/feat/x", core });
	assert.deepEqual(passed, { mode: "crud", why: "commit-subjects.check is not mechanical in the hero's config", commits: 1, refusals: [] });
	change("crud: section", {});
	assert.match((await checkCommitSubjects({ dir, base: "origin/main", head: "HEAD", core })).refusals.join("\n"), /blocked by crud: commit subjects:/);
});

test("checkCommitSubjects refuses a revision that names no commit and a directory in no repo", async () => {
	const { dir } = await subjectsHero("subjects-range-bad");
	await assert.rejects(checkCommitSubjects({ dir, base: "main", head: "nowhere", core }), /nowhere names no commit/);
	const nowhere = tempDir("subjects-range-nowhere");
	await assert.rejects(checkCommitSubjects({ dir: nowhere, base: "main", head: "HEAD", core }), /checkCommitSubjects runs in a git repo/);
});

test("commit-subjects is no command: help lists none, and launch refuses it", async () => {
	const dir = tempDir("subjects-no-command");
	assert.doesNotMatch(ok(await run([], dir)), /commit-subjects/);
	assert.doesNotMatch(ok(await run(["--help", "--more"], dir)), /commit-subjects/);
	assert.notEqual((await run(["commit-subjects", "--check", "main..HEAD"], dir)).code, 0);
});

// A cape core may never name, spelled backwards so that this test does not name it either.
const UNNAMED = ["ytak"].map((name) => [...name].reverse().join(""));

test("core names no real cape: not in its code, docs, config, workflows or tests", () => {
	const hits: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir)) {
			if (entry === "node_modules" || entry === ".git" || entry === "dist" || entry === "capes" || entry === "workspace") continue;
			const path = join(dir, entry);
			if (statSync(path).isDirectory()) walk(path);
			else if (UNNAMED.some((name) => new RegExp(`\\b${name}\\b`, "i").test(readFileSync(path, "utf8")))) hits.push(relative(repoDir, path));
		}
	};
	for (const top of ["src", "kb", "scripts", "test", ".github", ".nosedive"]) walk(join(repoDir, top));
	assert.deepEqual(hits, []);
});

test("the CI script imports checkCommitSubjects from a core module and runs no nosedive command", async () => {
	const script = join(repoDir, "scripts", "check-commit-subjects.mjs");
	const module = join(tempDir("subjects-script-core"), "core.mjs");
	writeFileSync(module, `export { checkCommitSubjects } from ${JSON.stringify(pathToFileURL(join(repoDir, "src", "i01a2a450187276bfa6542f99885777f8.ts")).href)};\nexport const id = ${JSON.stringify(core.id)};\n`);
	const { dir, change } = await subjectsHero("subjects-script", ON);
	const runScript = (branch: string) => spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", script], { cwd: dir, encoding: "utf8", env: { ...process.env, BASE: "origin/main", HEAD: "HEAD", BRANCH: branch, NOSEDIVE_CORE_MODULE: module } });
	change("misc: a script", { "scripts/x.sh": "x\n" });
	const passed = runScript("nosedive/h/feat/x");
	assert.equal(passed.status, 0, passed.stderr);
	assert.equal(passed.stdout.trim(), "1 commit in origin/main..HEAD pass the mechanical commit-subjects check: nosedive/h/feat/x matches commit-subjects.branches.");
	const wrong = change("feat(x): another", { "scripts/y.sh": "y\n" });
	const refused = runScript("nosedive/h/feat/x");
	assert.equal(refused.status, 1);
	assert.equal(refused.stderr.trim(), `push to refs/heads/nosedive/h/feat/x blocked: ${wrong} "feat(x): another" should be "misc: ..." (touches scripts/y.sh)`);
	const text = readFileSync(script, "utf8");
	assert.match(text, /core\.checkCommitSubjects\(/);
	assert.doesNotMatch(text, /child_process|spawn|exec/, "no subprocess");
});

test("the reusable CI workflow builds core, seeds with it, and runs the script on a pull request's range and head branch", () => {
	const text = readFileSync(join(repoDir, ".github", "workflows", "commit-subjects.yml"), "utf8");
	const workflow = parse(text) as { on: Record<string, unknown>; jobs: Record<string, { steps: { run?: string; env?: Record<string, string> }[] }> };
	assert.deepEqual(Object.keys(workflow.on), ["workflow_call"], "a hero calls it; it runs on nothing of core's");
	const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
	const check = steps.find((step) => step.run?.includes("check-commit-subjects.mjs"));
	assert.equal(check?.run, "node ../core/scripts/check-commit-subjects.mjs");
	assert.deepEqual(check?.env, {
		BASE: "${{ github.event.pull_request.base.sha }}",
		HEAD: "${{ github.event.pull_request.head.sha }}",
		BRANCH: "${{ github.event.pull_request.head.ref }}",
	});
	assert.ok(steps.findIndex((step) => step.run?.includes("npm run build")) < steps.findIndex((step) => step.run?.endsWith(" seed")), "core is built first");
	assert.ok(steps.findIndex((step) => step.run?.endsWith(" seed")) < steps.indexOf(check!), "seed builds the worn capes first");
	assert.ok(steps.every((step) => !/\bnosedive\b(?!-)\s+commit-subjects|npx/.test(step.run ?? "")), "no nosedive subcommand checks anything");
});
