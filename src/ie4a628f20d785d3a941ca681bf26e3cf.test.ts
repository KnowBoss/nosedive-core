// seed [--no-capes] [--root-kind <kind>] [--workspace] [--migrate] [--no-migrate]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { parseDocument } from "yaml";
import { LEGACY_CAPES } from "./i01a1b14c48f277e79466d8ed690da136.ts";
import { MIGRATIONS } from "./i01a175dbf4517dafa3a9048ecd98ab84.ts";
import { i01a1335482f876d6808aec457f512e80 as readKbDoc } from "./i01a1335482f876d6808aec457f512e80.ts";
import { digestOf, versionOf } from "./i01a147171f057d019118aaa1f269f5fd.ts";
import { ie4a628f20d785d3a941ca681bf26e3cf as seed, prePushGate } from "./ie4a628f20d785d3a941ca681bf26e3cf.ts";
import type { Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
// @ts-expect-error the shared loader is plain JavaScript
import { sourceCape } from "../scripts/source-cape.mjs";
import { CORE, git, gitRepo, greetCapeRepo, kbOf, kbPath, ok, registerRepo, run, setCapes, tempBridge, tempDir } from "../test/harness.ts";

const core: Cape = await sourceCape();
/** The config lines that list every migration core has. */
const LISTED = MIGRATIONS.map((migration) => `  - ${migration.id}\n`).join("");

/** Seeds a repo of September's shape, which launch refuses to run anything on (legacy-hero-guard), by calling the action itself. */
async function seedSeptember(dir: string, noCapes: boolean): Promise<string> {
	const out: string[] = [];
	const ctx = { cwd: dir, capes: [core], out: (text: string) => void out.push(text), err: () => {}, stdin: async () => "" };
	await seed({ noCapes, rootKind: "base", workspace: false, migrate: false, noMigrate: false }, ctx);
	return out.join("\n");
}

/** The id and roots a repo's config lists. */
function configOf(dir: string): { id: string; roots: string[]; text: string } {
	const text = readFileSync(join(dir, ".nosedive", "config.yaml"), "utf8");
	return { id: /^id: (\S+)$/m.exec(text)![1]!, roots: [.../^roots:\n((?: {2}- \S+\n)+)/m.exec(text)![1]!.matchAll(/^ {2}- (\S+)$/gm)].map((match) => match[1]!), text };
}

test("makes a git repo a nosedive repo, its config naming its id and one root of kind base, in one commit", async () => {
	const dir = gitRepo("seed");
	const repo = basename(dir);
	assert.match(ok(await run(["seed"], dir)), new RegExp(`^seeded ${repo}\nInstalled nosedive pre-push hook: `));
	const { id, roots, text } = configOf(dir);
	const root = roots[0]!.replace(/^kb\/|\.md$/g, "");
	assert.equal(text, `id: ${id}\nmigrations:\n${LISTED}roots:\n  - kb/${root}.md\n`, "already in today's shape, and no workspace unless asked");
	assert.equal(id, root, "the primary root's id is the repo's");
	assert.equal(readFileSync(join(dir, "README.md"), "utf8"), `# [${repo}](kb/${root}.md)\n`, "a README linking the primary root");
	// Its kind is core's, which it says in a canonical scope, naming the version of core's base kind.
	const kind = { ...(core.kinds.base as object), name: "base", owner: CORE, repoDir: core.repoDir };
	const version = versionOf(kind);
	assert.equal(readFileSync(join(dir, "kb", `${root}.md`), "utf8"), `---\nkind: base\nid: ${root}\nname: ${repo}\ngist: "What ${repo} holds"\nscopes:\n  - ${CORE}:\n      canonical: true\n      version: ${version}\n      schema: ${digestOf(kind)}\n---\n\n# ${repo}\n`, "named after the repo");
	assert.equal(readFileSync(join(dir, ".nosedive", ".gitignore"), "utf8"), "cache/\ncapes/\nlocal/\n");
	assert.equal(existsSync(join(dir, ".gitignore")), false, "no workspace and no cape root, so no lockfile line");
	assert.equal(existsSync(join(dir, "workspace")), false);
	assert.equal(git(["log", "--format=%s"], dir), `seed: ${repo} set up`, "the subject is unchanged by feats");
	assert.equal(git(["log", "--format=%(trailers:only,unfold)"], dir).trim(), "Co-Authored-By: nosedive source <noreply@nosedive.dev>", "and ends with nosedive's co-author, once");
	assert.equal(existsSync(join(dir, "AGENTS.md")), false, "a base gets no agent surface: only a hero does");
	assert.equal(git(["status", "--porcelain"], dir), "");
});

test("--workspace makes it able to do work, and a cape root keeps its lockfile committable too", async () => {
	const hero = gitRepo("seed-workspace");
	ok(await run(["seed", "--workspace"], hero));
	const { id, roots, text } = configOf(hero);
	assert.deepEqual(roots, [`kb/${id}.md`]);
	assert.match(readFileSync(join(hero, roots[0]!), "utf8"), /^---\nkind: hero\n/);
	assert.equal(existsSync(join(hero, "self")), false);
	assert.equal(readFileSync(join(hero, "README.md"), "utf8"), `# [${basename(hero)}](kb/${id}.md)\n`);
	const cape = gitRepo("seed-cape-beside-hero");
	ok(await run(["seed", "--root-kind", "cape"], cape));
	assert.deepEqual(configOf(cape).roots, [`kb/${configOf(cape).id}.md`]);
	assert.equal(existsSync(join(cape, "self")), false);
	const capeWithWorkspace = gitRepo("seed-cape-workspace");
	ok(await run(["seed", "--root-kind", "cape", "--workspace"], capeWithWorkspace));
	assert.deepEqual(configOf(capeWithWorkspace).roots, [`kb/${configOf(capeWithWorkspace).id}.md`]);
	assert.match(readFileSync(join(capeWithWorkspace, configOf(capeWithWorkspace).roots[0]!), "utf8"), /^---\nkind: cape\n/);
	assert.equal(text, `id: ${id}\nmigrations:\n${LISTED}workspace: ./workspace\nroots:\n  - ${roots[0]}\n`);
	assert.equal(readFileSync(join(hero, ".gitignore"), "utf8"), "!package-lock.json\n", "the repo's own .gitignore is the user's, but for its lockfile");
	const later = gitRepo("seed-workspace-later");
	ok(await run(["seed"], later));
	const previousRoots = configOf(later).roots;
	ok(await run(["seed", "--workspace"], later));
	assert.deepEqual(configOf(later).roots, previousRoots, "adding a workspace preserves the configured roots");
	assert.match(readFileSync(join(later, previousRoots[0]!), "utf8"), /^---\nkind: hero\n/, "a previously recorded no-op migration retries on workspace promotion");
	assert.match(configOf(later).text, /^workspace: \.\/workspace$/m, "added to a repo that lacked one");
	assert.equal(existsSync(join(later, "workspace", ".gitignore")), true);
	const laterCape = gitRepo("seed-cape-workspace-later");
	ok(await run(["seed", "--root-kind", "cape"], laterCape));
	ok(await run(["seed", "--workspace"], laterCape));
	assert.match(readFileSync(join(laterCape, configOf(laterCape).roots[0]!), "utf8"), /^---\nkind: cape\n/, "a cape stays a cape when work is enabled");
});

test("leaves an existing repo's config alone, and says it is seeded", async () => {
	const dir = gitRepo("seed-again");
	ok(await run(["seed"], dir));
	const config = join(dir, ".nosedive", "config.yaml");
	writeFileSync(config, `${readFileSync(config, "utf8")}custom: value # kept\n`);
	git(["commit", "-qam", "custom"], dir);
	const out = ok(await run(["seed"], dir));
	assert.equal(out, `${basename(dir)} is already seeded`);
	assert.match(readFileSync(config, "utf8"), /custom: value # kept\n/);
});

test("a new hero mints, reads, edits and renders its home docs through the configured root", async () => {
	const hero = gitRepo("seed-home-readers");
	ok(await run(["seed", "--workspace"], hero));
	const { id, roots } = configOf(hero);
	const path = ok(await run(["crud", "core:memo", "A home doc", "--name", "home-note"], hero));
	assert.match(path, /^kb\/[0-9a-f-]{36}\.md$/);
	const note = basename(path, ".md");
	assert.match(ok(await run(["crud", note], hero)), /name: home-note/);
	ok(await run(["crud", note, "--title", "Edited home note"], hero));
	assert.match(ok(await run(["crud", note], hero)), /# Edited home note/);
	ok(await run(["crud", id, "--links", "-"], hero, `${path}:\n  rel: notes.feat\n`));
	assert.match(ok(await run(["seed", "--no-capes"], hero)), /rendered the tree of /);
	assert.match(readFileSync(join(hero, roots[0]!), "utf8"), new RegExp(`\\[Edited home note\\]\\(${note}\\.md\\)`));
	assert.equal(existsSync(join(hero, "self")), false);
});

test("builds the capes config names, so their actions run", async () => {
	const bridge = await tempBridge("seed-capes");
	const repo = greetCapeRepo();
	await registerRepo(bridge, "greet-cape", repo);
	setCapes(bridge, ["greet-cape"]);

	const missing = await run(["greet", "ann"], bridge);
	assert.equal(missing.code, 1);
	assert.match(missing.err, /unknown action: greet\n[^]*greet-cape\n {2}not built: run `nosedive seed`/);

	const commit = git(["rev-parse", "HEAD"], repo);
	assert.match(ok(await run(["seed"], bridge)), new RegExp(`built cape greet-cape \\S+ \\(${commit.slice(0, 7)}\\): greet`));
	assert.match(ok(await run(["greet", "ann"], bridge)), /^hello ann [0-9a-f-]{36}$/);
	assert.doesNotMatch(git(["status", "--porcelain", "--untracked-files=all"], bridge), /capes/, "built capes stay out of git");
});

test("builds the capes a root other than the primary wears, so they run there (seed-builds-every-roots-capes)", async () => {
	const bridge = await tempBridge("seed-capes-every-root");
	const repo = greetCapeRepo();
	const id = await registerRepo(bridge, "greet-cape", repo);
	ok(await run(["--at", "docs", "seed", "--root-kind", "base"], bridge));
	// Worn by the second root alone, by hand, so nothing but seed builds it.
	const path = join(bridge, "docs", "kb", `${basename(git(["ls-files", "docs/kb"], bridge), ".md")}.md`);
	writeFileSync(path, readFileSync(path, "utf8").replace(/\n---\n/, `\nlinks:\n  - .nosedive/repos/${id}.md:\n      rel: .cape\n---\n`));
	git(["add", "-A"], bridge);
	git(["commit", "-qm", "the docs root wears greet-cape"], bridge);
	assert.match((await run(["--at", "docs", "greet", "ann"], bridge)).err, /greet-cape\n {2}not built: run `nosedive seed`/);
	const commit = git(["rev-parse", "HEAD"], repo);
	assert.match(ok(await run(["seed"], bridge)), new RegExp(`built cape greet-cape \\S+ \\(${commit.slice(0, 7)}\\): greet`));
	assert.match(ok(await run(["--at", "docs", "greet", "ann"], bridge)), /^hello ann [0-9a-f-]{36}$/);
	assert.match((await run(["greet", "ann"], bridge)).err, /unknown action: greet/, "the primary wears it not");
});

test("scaffolds a cape's missing code files in one commit, and no hero's (seed-scaffolds-capes)", async () => {
	const dir = gitRepo("seed-scaffolds");
	ok(await run(["seed", "--root-kind", "cape"], dir));
	const id = "01a1335b-f253-7b80-ab64-d2f9a03c9634";
	writeFileSync(join(kbOf(dir), `${id}.md`), `---\nkind: action\nid: ${id}\nname: greet\ngist: "Greets"\nmeta:\n  usages:\n    - greet <who>\nscopes:\n  - ${CORE}:\n      canonical: true\n---\n`);
	git(["add", "-A"], dir);
	git(["commit", "-qm", "an action doc"], dir);
	const out = ok(await run(["seed"], dir));
	assert.match(out, new RegExp(`scaffolded ${basename(dir)}:\\n {2}created src/i${id.replace(/-/g, "")}\\.ts\\n`));
	assert.equal(git(["log", "-1", "--format=%s"], dir), `seed: ${basename(dir)} scaffolded`);
	assert.equal(git(["status", "--porcelain"], dir), "", "all of it committed");
	assert.doesNotMatch(ok(await run(["seed"], dir)), /scaffolded/, "nothing left to scaffold");

	const hero = await tempBridge("seed-scaffolds-hero");
	assert.doesNotMatch(ok(await run(["seed"], hero)), /scaffolded/);
});

test("builds a pinned commit once, of a cape, and --no-capes builds nothing", async () => {
	const bridge = await tempBridge("seed-pinned");
	const repo = greetCapeRepo();
	await registerRepo(bridge, "greet-cape", repo);
	setCapes(bridge, [`greet-cape@${git(["rev-parse", "HEAD"], repo)}`]);
	assert.doesNotMatch(ok(await run(["seed", "--no-capes"], bridge)), /cape/);
	assert.match(ok(await run(["seed"], bridge)), /built cape greet-cape@/);
	assert.match(ok(await run(["seed"], bridge)), /cape greet-cape@\S+ is built/);
	assert.match(ok(await run(["greet", "bo"], bridge)), /^hello bo /);
});

test("builds every cape it can, then names each that failed and the core that last built it", async () => {
	const bridge = await tempBridge("seed-failing");
	await registerRepo(bridge, "greet-cape", greetCapeRepo());
	const broken = await registerRepo(bridge, "broken-cape", greetCapeRepo({ plain: true }));
	const manifest = join(bridge, ".nosedive", "capes", "manifest.json");
	mkdirSync(dirname(manifest), { recursive: true });
	const old = { id: "old", repo: broken, ref: "", commit: "c0ffee0000000000000000000000000000000000", core: "older-core", coreVersion: "2026.1.1-1" };
	writeFileSync(manifest, JSON.stringify([{ ...old, actions: {}, needs: {}, version: "v", builtAt: "2026-01-01T00:00:00.000Z" }]));
	setCapes(bridge, ["broken-cape", "greet-cape"]);

	const seeded = await run(["seed"], bridge);
	assert.equal(seeded.code, 1);
	assert.match(seeded.out, /built cape greet-cape /);
	assert.match(seeded.err, /- broken-cape: broken-cape is not a cape: it has no root\n {2}it last built at c0ffee0 with core 2026\.1\.1-1: pin it there, with `ref: c0ffee0{34}` on its \.cape link, or go back to that core/);
	assert.match(ok(await run(["greet", "ann"], bridge)), /^hello ann /, "the capes that built still run");
});

test("builds capes whose actions clash, and the launcher asks which, as <cape>:<action>", async () => {
	const bridge = await tempBridge("seed-clash");
	await registerRepo(bridge, "greet-cape", greetCapeRepo());
	await registerRepo(bridge, "other-greet", greetCapeRepo({ name: "other-greet" }));
	setCapes(bridge, ["greet-cape", "other-greet"]);
	ok(await run(["seed"], bridge));
	const ambiguous = await run(["greet", "ann"], bridge);
	assert.equal(ambiguous.code, 1);
	assert.match(ambiguous.err, /greet is an action of greet-cape and other-greet: name one, as `greet-cape:greet` or `other-greet:greet`/);
	assert.match(ok(await run(["other-greet:greet", "ann"], bridge)), /^hello ann /);
	assert.match((await run(["nosedive-core:greet", "ann"], bridge)).err, /nosedive-core has no action greet/);
	assert.match((await run(["nope:greet", "ann"], bridge)).err, /no cape nope in this hero's config `capes`/);
	assert.match(ok(await run(["nosedive-core:mint"], bridge)), /^[0-9a-f-]{36}$/, "core's own actions run under its name too");
});

test("refuses outside a git repo", async () => {
	const result = await run(["seed"], tempDir("seed-no-git"));
	assert.equal(result.code, 1);
	assert.match(result.err, /not a git repo/);
});

test("through launch, seed matches its usage, binds its flags and exits 1 with its error on stderr, in a repo and in one mid-migration that legacy-hero-guard lets through", async () => {
	const dir = gitRepo("seed-through-launch");
	const said = ok(await run(["seed", "--no-capes", "--root-kind", "cape"], dir));
	assert.match(said, new RegExp(`^seeded ${basename(dir)}\n`));
	assert.match(readFileSync(join(dir, configOf(dir).roots[0]!), "utf8"), /^---\nkind: cape\n/, "--root-kind bound");
	assert.doesNotMatch(said, /built cape/, "--no-capes bound");
	const unknown = await run(["seed", "--no-such-flag"], dir);
	assert.deepEqual([unknown.code, unknown.out], [1, ""]);
	assert.match(unknown.err, /^nosedive: /);
	// A backlog beside roots is a hero part-way through its migration, not September's.
	const half = await tempBridge("seed-through-launch-half");
	const config = join(half, ".nosedive", "config.yaml");
	writeFileSync(config, `${readFileSync(config, "utf8")}backlog: ${configOf(half).id}\n`);
	const both = await run(["seed", "--migrate", "--no-migrate"], half);
	assert.deepEqual([both.code, both.out], [1, ""]);
	assert.equal(both.err, "nosedive: seed takes --migrate or --no-migrate, not both");
});

test("--root-kind makes the root a declared kind, such as cape", async () => {
	const dir = gitRepo("seed-root-kind");
	ok(await run(["seed", "--root-kind", "cape"], dir));
	assert.match(readFileSync(join(dir, configOf(dir).roots[0]!), "utf8"), /^---\nkind: cape\n/);
	// A cape's lockfile is committable even when an ignore outside the repo hides lockfiles.
	writeFileSync(join(dir, ".git", "info", "exclude"), "package-lock.json\n");
	writeFileSync(join(dir, "package-lock.json"), "{}\n");
	assert.equal(git(["status", "--porcelain", "package-lock.json"], dir), "?? package-lock.json");
	const undeclared = await run(["seed", "--root-kind", "galleon"], gitRepo("seed-root-galleon"));
	assert.equal(undeclared.code, 1);
	assert.match(undeclared.err, /no kind galleon is declared, so it cannot be the root's kind/);
});

test("migrates an older config first, its backlog becoming its one root, and says so", async () => {
	const dir = gitRepo("seed-backlog");
	const root = ok(await run(["mint"], dir));
	mkdirSync(join(dir, "kb"));
	writeFileSync(join(dir, "kb", `${root}.md`), `---\nkind: memo\nid: ${root}\nname: old\n---\n\n# old\n`);
	mkdirSync(join(dir, ".nosedive"));
	const config = join(dir, ".nosedive", "config.yaml");
	writeFileSync(config, `kb: ./kb\nbacklog: ${root}\n`);
	git(["add", "-A"], dir);
	git(["commit", "-qm", "older"], dir);
	const said = await seedSeptember(dir, true);
	assert.match(said, new RegExp(`^migrated ${basename(dir)}: legacy-capes\nmigrated ${basename(dir)}: baseline$`, "m"));
	// A legacy hero wears the legacy cape, which --no-capes does not build, so canonical-kinds waits for it.
	assert.match(said, /^canonical-kinds: waiting for nosedive-legacy to build/m);
	const after = parseDocument(readFileSync(config, "utf8")).toJS() as Record<string, unknown>;
	assert.deepEqual(after, { migrations: MIGRATIONS.slice(0, 2).map((migration) => migration.id), id: root, roots: [`kb/${root}.md`] });
	assert.match(readFileSync(join(dir, "kb", `${root}.md`), "utf8"), /\nkind: base\n/);
	assert.match(git(["log", "--format=%s"], dir), /\nmigrate: baseline\n/);
	// Converted, it is a repo seed knows: what waited is asked about like any pending migration.
	const asked = await run(["seed", "--no-capes"], dir);
	assert.equal(asked.code, 1);
	assert.match(asked.err, /^- canonical-kinds: /m);
	assert.doesNotMatch(ok(await run(["seed", "--no-capes", "--migrate"], dir)), /migrated/, "once");
});

/** HEAD and the working tree, which a refused seed leaves as they were. */
const state = (dir: string) => `${git(["rev-parse", "HEAD"], dir)}\n${git(["status", "--porcelain", "--untracked-files=all"], dir)}`;
const FENCE = MIGRATIONS.at(-1)!;

/** A hero seeded before core had its last migration. */
async function heroBehind(label: string): Promise<{ dir: string; config: string }> {
	const dir = await tempBridge(label);
	const config = join(dir, ".nosedive", "config.yaml");
	writeFileSync(config, readFileSync(config, "utf8").replace(`  - ${FENCE.id}\n`, ""));
	git(["commit", "-qam", "seeded by an older core"], dir);
	return { dir, config };
}

test("a new hero and a converted legacy repo migrate unasked (seed-asks-before-migrating)", async () => {
	const hero = gitRepo("seed-new-hero-migrates");
	ok(await run(["seed", "--workspace"], hero));
	assert.match(configOf(hero).text, new RegExp(`^migrations:\n${LISTED}`, "m"));
	const legacy = gitRepo("seed-legacy-migrates");
	const root = ok(await run(["mint"], legacy));
	mkdirSync(join(legacy, "kb"));
	writeFileSync(join(legacy, "kb", `${root}.md`), `---\nkind: memo\nid: ${root}\nname: old\n---\n\n# old\n`);
	mkdirSync(join(legacy, ".nosedive"));
	writeFileSync(join(legacy, ".nosedive", "config.yaml"), `kb: ./kb\nbacklog: ${root}\n`);
	git(["add", "-A"], legacy);
	git(["commit", "-qm", "legacy"], legacy);
	assert.match(await seedSeptember(legacy, true), /^migrated \S+: baseline$/m);
});

test("seeds a legacy hero with no shipped legacy build by cloning the cape at the commit core pins", async () => {
	// A stand-in for nosedive-legacy on a local remote, so nothing here reaches the network.
	const stand = greetCapeRepo();
	const remote = join(tempDir("seed-legacy-remote"), "legacy.git");
	git(["clone", "-q", "--bare", stand, remote], dirname(remote));
	const pin = LEGACY_CAPES[0]!;
	const kept = { ...pin };
	Object.assign(pin, { origin: remote, commit: git(["rev-parse", "HEAD"], stand) });
	try {
		const legacy = gitRepo("seed-legacy-clones");
		const root = ok(await run(["mint"], legacy));
		mkdirSync(join(legacy, "kb"));
		writeFileSync(join(legacy, "kb", `${root}.md`), `---\nkind: memo\nid: ${root}\nname: old\n---\n\n# old\n`);
		mkdirSync(join(legacy, ".nosedive"));
		writeFileSync(join(legacy, ".nosedive", "config.yaml"), `kb: ./kb\nbacklog: ${root}\n`);
		git(["add", "-A"], legacy);
		git(["commit", "-qm", "legacy"], legacy);
		const said = await seedSeptember(legacy, false);
		assert.match(said, /^migrated \S+: legacy-capes$/m);
		assert.match(said, /^built cape /m);
		assert.doesNotMatch(said, /using the build shipped/);
		const clone = join(legacy, ".nosedive", "capes", "src", pin.id);
		assert.ok(existsSync(join(clone, ".git")), "cloned from the cape's repo");
		assert.equal(git(["rev-parse", "HEAD"], clone), pin.commit, "at the pinned commit");
	} finally {
		Object.assign(pin, kept);
	}
});

test("refuses to migrate a repo it knows unasked, changing nothing, and lists each pending migration's name, gist, doc and crud", async () => {
	const { dir, config } = await heroBehind("seed-asks");
	const before = state(dir);
	const asked = await run(["seed"], dir);
	assert.equal(asked.code, 1);
	const gist = String(readKbDoc(core.docs[FENCE.id]!.text).fm.gist);
	const link = relative(dir, join(core.repoDir!, "kb", `${FENCE.id}.md`)).replace(/\\/g, "/");
	assert.equal(
		asked.err,
		`nosedive: seed changed nothing: ${basename(dir)} has a migration to run\n- ${FENCE.name}: ${gist}\n  [${FENCE.name}](${link})\n  nosedive crud --read ${FENCE.id}\nrerun with --migrate to run them all, or --no-migrate to seed without them`,
	);
	assert.equal(state(dir), before);
	// The link is relative to where seed runs.
	const sub = join(dir, "kb");
	const fromSub = (await run(["seed"], sub)).err;
	assert.ok(fromSub.includes(`[${FENCE.name}](${relative(sub, join(core.repoDir!, "kb", `${FENCE.id}.md`)).replace(/\\/g, "/")})`), fromSub);
	assert.equal(state(dir), before);
	const both = await run(["seed", "--migrate", "--no-migrate"], dir);
	assert.match(both.err, /--migrate or --no-migrate, not both/);
	assert.equal(state(dir), before);
	assert.doesNotMatch(readFileSync(config, "utf8"), new RegExp(FENCE.id));
});

test("--migrate runs every pending migration; --no-migrate seeds without them, so the next seed asks again", async () => {
	const { dir, config } = await heroBehind("seed-migrate-flags");
	ok(await run(["seed", "--no-migrate"], dir));
	assert.doesNotMatch(readFileSync(config, "utf8"), new RegExp(FENCE.id), "left pending");
	assert.equal(git(["status", "--porcelain"], dir), "");
	assert.equal((await run(["seed"], dir)).code, 1, "and asked about again");
	ok(await run(["seed", "--migrate"], dir));
	assert.match(readFileSync(config, "utf8"), new RegExp(`^  - ${FENCE.id}$`, "m"));
	assert.equal(git(["log", "-1", "--format=%s"], dir), `migrate: ${FENCE.name}`);
	// With nothing pending, either flag changes nothing.
	const before = state(dir);
	for (const flag of ["--migrate", "--no-migrate"]) assert.equal(ok(await run(["seed", flag], dir)), `${basename(dir)} is already seeded`);
	assert.equal(ok(await run(["seed"], dir)), `${basename(dir)} is already seeded`);
	assert.equal(state(dir), before);
});

test("a workspace ignores itself, and moves when its path changes", async () => {
	const base = gitRepo("seed-hero");
	ok(await run(["seed", "--workspace"], base));
	const config = join(base, ".nosedive", "config.yaml");
	assert.equal(readFileSync(join(base, "workspace", ".gitignore"), "utf8"), "*\n");
	assert.doesNotMatch(readFileSync(join(base, ".gitignore"), "utf8"), /workspace/, "the workspace ignores itself, not through the repo's .gitignore");
	writeFileSync(join(base, "workspace", "clone.txt"), "checked out\n");
	assert.equal(git(["status", "--porcelain", "--untracked-files=all"], base), "");

	writeFileSync(config, readFileSync(config, "utf8").replace("workspace: ./workspace", "workspace: ./repos"));
	git(["commit", "-qam", "move the workspace"], base);
	ok(await run(["seed"], base));
	assert.equal(existsSync(join(base, "workspace")), false);
	assert.equal(readFileSync(join(base, "repos", "clone.txt"), "utf8"), "checked out\n", "moved, clones and all");
});

test("renders each root's tree from its feat links, and leaves it once rendered", async () => {
	const dir = await tempBridge("seed-tree");
	const root = configOf(dir).id;
	const memo = ok(await run(["crud", "core:memo", "free", "level"], dir)).replace(/^.*\/|\.md$/g, "");
	ok(await run(["crud", root, "--links", "-"], dir, `${kbPath(dir, memo)}:\n  rel: levels.feat\n`));
	assert.match(ok(await run(["seed", "--no-capes"], dir)), /rendered the tree of /);
	assert.ok(readFileSync(join(kbOf(dir), `${root}.md`), "utf8").endsWith(`\n## Levels\n\n- [free level](${memo}.md): free level\n`));
	assert.equal(git(["log", "-1", "--format=%s"], dir), `seed: ${basename(dir)} tree rendered`);
	assert.doesNotMatch(ok(await run(["seed", "--no-capes"], dir)), /rendered/);
});

test("leaves the body of a root that links no .feat as its author wrote it, and renders it once it links one", async () => {
	const dir = await tempBridge("seed-foreign-body");
	const root = configOf(dir).id;
	const path = join(kbOf(dir), `${root}.md`);
	ok(await run(["crud", root, "--body", "-"], dir, "\n# Show\n\nWhat the show is about, in its author's words.\n"));
	const body = readFileSync(path, "utf8");
	assert.doesNotMatch(ok(await run(["seed", "--no-capes"], dir)), /rendered/);
	assert.equal(readFileSync(path, "utf8"), body);
	const memo = ok(await run(["crud", "core:memo", "free", "level"], dir)).replace(/^.*\/|\.md$/g, "");
	ok(await run(["crud", root, "--links", "-"], dir, `${kbPath(dir, memo)}:\n  rel: levels.feat\n`));
	assert.match(ok(await run(["seed", "--no-capes"], dir)), /rendered the tree of /);
	assert.doesNotMatch(readFileSync(path, "utf8"), /author's words/);
});

test("refuses a config root outside the hero's git checkout, naming it, and writes nothing", async () => {
	const hero = await tempBridge("seed-outside-hero");
	const other = await tempBridge("seed-outside-other");
	const outside = join(kbOf(other), `${configOf(other).id}.md`);
	const config = join(hero, ".nosedive", "config.yaml");
	const doc = parseDocument(readFileSync(config, "utf8"));
	(doc.get("roots") as { add: (value: string) => void }).add(outside.replace(/\\/g, "/"));
	writeFileSync(config, doc.toString({ lineWidth: 0 }));
	git(["commit", "-qam", "list a root outside"], hero);
	const [heroHead, otherHead, otherBody] = [git(["rev-parse", "HEAD"], hero), git(["rev-parse", "HEAD"], other), readFileSync(outside, "utf8")];
	const refused = await run(["seed", "--no-capes"], hero);
	assert.equal(refused.code, 1);
	assert.ok(refused.err.includes(`root ${configOf(other).id} at ${dirname(outside)}, outside this git checkout`), refused.err);
	assert.deepEqual([git(["rev-parse", "HEAD"], hero), git(["status", "--porcelain"], hero)], [heroHead, ""]);
	assert.deepEqual([git(["rev-parse", "HEAD"], other), git(["status", "--porcelain"], other), readFileSync(outside, "utf8")], [otherHead, "", otherBody]);
});

test("--at seeds a directory of the hero as a cape and lists its root in the hero's roots, in one commit, with no .git of its own", async () => {
	const hero = await tempBridge("seed-at");
	const before = git(["rev-parse", "HEAD"], hero);
	assert.equal(ok(await run(["--at", "tools/spec", "seed", "--root-kind", "cape"], hero)), "seeded spec");
	const cape = join(hero, "tools", "spec");
	const { id, roots } = configOf(cape);
	assert.deepEqual(roots, [`kb/${id}.md`]);
	assert.match(readFileSync(join(cape, roots[0]!), "utf8"), /^---\nkind: cape\nid: \S+\nname: spec\n/);
	assert.equal(existsSync(join(cape, ".git")), false);
	assert.equal(git(["log", "-1", "--format=%s"], hero), "seed: spec set up");
	assert.equal(git(["status", "--porcelain", "--untracked-files=all"], hero), "");
	assert.match(git(["diff", "--name-only", `${before}..HEAD`], hero), /^\.nosedive\/config\.yaml$/m, "the hero's config is in the same commit");
	assert.deepEqual(configOf(hero).roots, [configOf(hero).roots[0], `tools/spec/kb/${id}.md`]);
	assert.notEqual(configOf(hero).id, id, "the hero is still the hero");
	assert.equal(ok(await run(["seed"], cape)), "spec is already seeded");
});

test("--at registers a cape seeded already but not listed, and says so", async () => {
	const hero = await tempBridge("seed-at-register");
	const cape = join(hero, "tools", "old");
	ok(await run(["--at", "tools/old", "seed", "--root-kind", "cape"], hero));
	// A cape made before roots listed it: take it out of the config again.
	const config = join(hero, ".nosedive", "config.yaml");
	writeFileSync(config, readFileSync(config, "utf8").replace(/ {2}- tools\/old\/.*\n/, ""));
	git(["commit", "-qam", "unlist"], hero);
	assert.equal(configOf(hero).roots.length, 1);
	assert.equal(ok(await run(["--at", "tools/old", "seed"], hero)), "registered old");
	assert.deepEqual(configOf(hero).roots.at(-1), `tools/old/kb/${configOf(cape).id}.md`);
	assert.equal(git(["log", "-1", "--format=%s"], hero), "seed: old registered");
	assert.match((await run(["--at", "tools/old", "seed"], hero)).err, /seeded and registered already/);
});

test("--at refuses a root, the workspace, .nosedive, a root's directory, a nested repo, a registered cape and a directory outside the hero, writing nothing", async () => {
	const hero = await tempBridge("seed-at-refuses");
	const outside = tempDir("seed-at-outside");
	const head = git(["rev-parse", "HEAD"], hero);
	assert.match((await run(["--at", "kb", "seed"], hero)).err, /names one of the hero's roots/);
	assert.match((await run(["--at", outside, "seed", "--root-kind", "cape"], hero)).err, /names one of the hero's roots, by quid/, "the launcher refuses a directory outside the hero");
	const refusals: [string, RegExp][] = [
		["workspace/spec", /outside the hero's workspace/],
		[".nosedive/spec", /outside \.nosedive/],
		["kb/spec", /inside the directory of a root/],
		[".", /inside the directory of a root|inside the hero/],
	];
	for (const [wrong, message] of refusals) assert.match((await run(["--at", wrong, "seed", "--root-kind", "cape"], hero)).err, message, wrong);
	ok(await run(["--at", "tools/spec", "seed", "--root-kind", "cape"], hero));
	const after = git(["rev-parse", "HEAD"], hero);
	assert.match((await run(["--at", "tools/spec", "seed", "--root-kind", "cape"], hero)).err, /seeded and registered already|names one of the hero's roots/);
	assert.match((await run(["--at", "tools/spec/src", "seed", "--root-kind", "cape"], hero)).err, /seeded on its own/);
	assert.match((await run(["--at", "tools/spec/kb/x", "seed", "--root-kind", "cape"], hero)).err, /inside the directory of a root|seeded on its own/);
	assert.match((await run(["--at", "tools", "seed", "--root-kind", "cape"], hero)).err, /holds the directory of a root/);
	assert.equal(git(["rev-parse", "HEAD"], hero), after);
	assert.equal(git(["rev-list", "--count", `${head}..HEAD`], hero), "1", "only the one seed committed");
});

test("seeds an unseeded repo nested under a seeded one, not the outer hero", async () => {
	const hero = await tempBridge("seed-nested");
	const nested = join(hero, "tools", "foo");
	mkdirSync(nested, { recursive: true });
	git(["init", "-q", "-b", "main"], nested);
	git(["config", "user.name", "Core Test"], nested);
	git(["config", "user.email", "core@example.com"], nested);
	const before = git(["rev-parse", "HEAD"], hero);
	assert.match(ok(await run(["seed"], nested)), /^seeded foo\nInstalled nosedive pre-push hook: /);
	assert.equal(existsSync(join(nested, ".nosedive", "config.yaml")), true);
	assert.equal(git(["rev-parse", "HEAD"], hero), before, "the outer hero is untouched");
});

/** The gate runs the nosedive that seeded, never a bare `npx nosedive`, which may find legacy: here, the source's dev launcher. */
const GATE = prePushGate(core);
const posix = (path: string) => path.replace(/\\/g, "/");
const LAUNCHER = `'${posix(GATE.launcher!)}'`;
const GUARD = `[ -f ${LAUNCHER} ] || { printf 'nosedive: %s is gone; run nosedive seed to re-point this pre-push hook\\n' ${LAUNCHER} >&2; exit 1; }`;
const SHIM = `#!/bin/sh\n# nosedive-managed\n${GUARD}\nexec ${GATE.command}\n`;
const hooksDir = (dir: string) => join(dir, ".git", "nosedive-hooks");
const hooksPath = (dir: string) => git(["config", "--get", "core.hooksPath"], dir);
/** Runs a hook as git does: argv from the remote, ref updates on stdin. */
function runHook(hook: string, stdin: string) {
	return spawnSync("sh", [posix(hook), "origin", "url"], { input: stdin, encoding: "utf8" });
}
/** A repo with a pilot hook at `path`, written as a pilot would. */
function pilotRepo(label: string, path: string, body: string): string {
	const dir = gitRepo(label);
	mkdirSync(dirname(join(dir, path)), { recursive: true });
	writeFileSync(join(dir, path), body, { mode: 0o755 });
	return dir;
}

test("places an LF-only executable pre-push shim and claims core.hooksPath on every seed, saying so once (seed-pre-push-hook-home)", async () => {
	const dir = gitRepo("seed-hook");
	const out = ok(await run(["seed"], dir));
	const hook = join(hooksDir(dir), "pre-push");
	assert.equal(out, `seeded ${basename(dir)}\nInstalled nosedive pre-push hook: ${hook}`);
	assert.equal(readFileSync(hook, "utf8"), SHIM);
	if (process.platform !== "win32") assert.notEqual(statSync(hook).mode & 0o111, 0, "executable");
	assert.equal(hooksPath(dir), posix(hooksDir(dir)));
	assert.equal(existsSync(join(dir, ".git", "hooks", "pre-push")), false);
	assert.equal(ok(await run(["seed"], dir)), `${basename(dir)} is already seeded`, "re-pinning is silent");
	// A missing hook comes back.
	rmSync(hook);
	ok(await run(["seed"], dir));
	assert.equal(readFileSync(hook, "utf8"), SHIM);
});

test("seeded pre-push blocks outgoing crud: subjects on branches and tags", async () => {
	const dir = gitRepo("seed-hook-crud");
	const remote = tempDir("seed-hook-remote");
	git(["init", "--bare", "-q"], remote);
	git(["remote", "add", "origin", posix(remote)], dir);
	git(["commit", "--allow-empty", "-qm", "crud: already published"], dir);
	git(["-c", "core.hooksPath=.git/hooks", "push", "origin", "main"], dir);
	ok(await run(["seed"], dir));

	const push = (...refs: string[]) => spawnSync("git", ["push", "origin", ...refs], {
		cwd: dir, encoding: "utf8", env: { ...process.env, NOSEDIVE_HERO: remote },
	});
	const commit = (subject: string, ...args: string[]) => git(["commit", "--allow-empty", "-qm", subject, ...args], dir);
	commit("feat(hook): add coverage", "-m", "crud: appears in the body");
	const clean = push("main", "main:clean-branch");
	assert.equal(clean.status, 0, clean.stderr);

	commit("crud: replace");
	const bad = git(["rev-parse", "--short", "HEAD"], dir);
	git(["-c", "tag.gpgSign=false", "tag", "-am", "Test tag", "crud-tag"], dir);
	commit("feat(hook): later commit");
	for (const refs of [["main"], ["main:new-branch"], ["refs/remotes/origin/main:refs/heads/another-branch", "crud-tag"]]) {
		const blocked = push(...refs);
		assert.equal(blocked.status, 1, blocked.stderr);
		assert.ok(blocked.stderr.includes(`${bad} crud: replace`), blocked.stderr);
		assert.match(blocked.stderr, /feat\(<name>\): <commit-gist>/);
	}
	const deletion = push(":clean-branch");
	assert.equal(deletion.status, 0, deletion.stderr);
});

test("in a hero a branch of another name may not push to the trunk, as push.default=upstream would (pre-push-upstream-trap)", async () => {
	const dir = gitRepo("seed-hook-upstream");
	const remote = posix(tempDir("seed-hook-upstream-remote"));
	git(["init", "--bare", "-q", remote], dir);
	git(["remote", "add", "origin", remote], dir);
	ok(await run(["seed", "--workspace"], dir));
	const push = (...args: string[]) => spawnSync("git", ["push", ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, NOSEDIVE_HERO: remote } });
	const tip = (ref: string) => git(["--git-dir", remote, "rev-parse", ref], dir);
	const trunk = push("-q", "origin", "main");
	assert.equal(trunk.status, 0, trunk.stderr);
	const published = tip("main");
	git(["fetch", "-q", "origin"], dir);
	git(["checkout", "-q", "-b", "work", "--track", "origin/main"], dir);
	git(["config", "push.default", "upstream"], dir);
	git(["commit", "--allow-empty", "-qm", "feat(kb): an ordinary change"], dir);
	const trap = push();
	assert.equal(trap.status, 1, trap.stderr);
	assert.ok(trap.stderr.includes("push to refs/heads/main blocked: the local branch work would land on the trunk main (a branch that tracks main pushes there under push.default=upstream).\nPush it to its own name: git push -u origin HEAD:refs/heads/work"), trap.stderr);
	assert.equal(tip("main"), published, "the trunk did not move");
	const own = push("-q", "-u", "origin", "HEAD:refs/heads/work");
	assert.equal(own.status, 0, own.stderr);
	const byCommit = push("-q", "origin", "HEAD:refs/heads/main");
	assert.equal(byCommit.status, 0, byCommit.stderr);

	// The remote's HEAD, as last fetched, names the trunk.
	git(["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/develop"], dir);
	const develop = push("origin", "work:refs/heads/develop");
	assert.equal(develop.status, 1, develop.stderr);
	assert.match(develop.stderr, /the local branch work would land on the trunk develop/);
	const main = push("-q", "origin", "work:refs/heads/main");
	assert.equal(main.status, 0, "main is no trunk then");
});

test("seeded pre-push checks the push URL and ignores stale tracking refs", async () => {
	const dir = gitRepo("seed-hook-push-url");
	const fetchRemote = posix(tempDir("seed-hook-fetch-remote"));
	const pushRemote = posix(tempDir("seed-hook-push-remote"));
	for (const remote of [fetchRemote, pushRemote]) git(["init", "--bare", "-q", remote], dir);
	git(["remote", "add", "origin", fetchRemote], dir);
	git(["commit", "--allow-empty", "-qm", "crud: only in the fetch remote"], dir);
	const tracked = git(["rev-parse", "HEAD"], dir);
	git(["-c", "core.hooksPath=.git/hooks", "push", "origin", "main"], dir);
	ok(await run(["seed"], dir));

	for (const destination of [pushRemote, fetchRemote]) {
		if (destination === fetchRemote) git(["--git-dir", fetchRemote, "update-ref", "-d", "refs/heads/main"], dir);
		git(["remote", "set-url", "--push", "origin", destination], dir);
		assert.equal(git(["rev-parse", "origin/main"], dir), tracked);
		const blocked = spawnSync("git", ["push", "origin", "main"], { cwd: dir, encoding: "utf8" });
		assert.equal(blocked.status, 1, blocked.stderr);
		assert.match(blocked.stderr, /crud: only in the fetch remote/);
		assert.equal(git(["--git-dir", destination, "for-each-ref", "refs/heads"], dir), "");
	}
});

test("runs the pilot's own pre-push first, replaying stdin to both, and its failure fails the push (seed-pre-push-hook-shim)", async () => {
	const dir = pilotRepo("seed-hook-chain", ".git/hooks/pre-push", '#!/bin/sh\ncat > "$(dirname "$0")/seen"\nexit 3\n');
	ok(await run(["seed"], dir));
	const hook = join(hooksDir(dir), "pre-push");
	assert.equal(readFileSync(hook, "utf8").startsWith(`#!/bin/sh\n# nosedive-managed\n${GUARD}\nrefs=$(cat)\n`), true);
	assert.equal(readFileSync(join(hooksDir(dir), "original-hooks-dir"), "utf8"), `${posix(join(dir, ".git", "hooks"))}\n`);
	assert.equal(readFileSync(join(dir, ".git", "hooks", "pre-push"), "utf8").startsWith("#!/bin/sh\ncat"), true, "the pilot's hook is never rewritten");
	const result = runHook(hook, "refs/heads/a 1 refs/heads/a 2\n");
	assert.equal(result.status, 3, "the pilot's failure is the push's");
	assert.equal(readFileSync(join(dir, ".git", "hooks", "seen"), "utf8"), "refs/heads/a 1 refs/heads/a 2\n");
	// Seeding again chains the recorded hook, not the managed one it now points at.
	const before = readFileSync(hook, "utf8");
	assert.equal(ok(await run(["seed"], dir)), `${basename(dir)} is already seeded`);
	assert.equal(readFileSync(hook, "utf8"), before);
	assert.equal(readFileSync(hook, "utf8").includes(`printf '%s\\n' "$refs" | ${GATE.command}\n`), true, "the pinned gate runs after the pilot's");
});

test("chains a pilot pre-push under a configured core.hooksPath and re-exports its other hooks", async () => {
	const dir = pilotRepo("seed-hook-path", ".githooks/pre-push", "#!/bin/sh\nexit 0\n");
	writeFileSync(join(dir, ".githooks", "pre-commit"), "#!/bin/sh\necho committing\n", { mode: 0o755 });
	git(["config", "core.hooksPath", ".githooks"], dir);
	ok(await run(["seed"], dir));
	assert.equal(hooksPath(dir), posix(hooksDir(dir)));
	assert.equal(readFileSync(join(hooksDir(dir), "original-hooks-dir"), "utf8"), `${posix(join(dir, ".githooks"))}\n`);
	assert.match(readFileSync(join(hooksDir(dir), "pre-push"), "utf8"), /pilot_hook=.*\.githooks\/pre-push/);
	assert.match(readFileSync(join(hooksDir(dir), "pre-commit"), "utf8"), /^#!\/bin\/sh\n\[ -x '.*\.githooks\/pre-commit' \] \|\| exit 0\nexec '.*\.githooks\/pre-commit' "\$@"\n$/);
	assert.equal(runHook(join(hooksDir(dir), "pre-commit"), "").stdout, "committing\n");
	rmSync(join(dir, ".githooks", "pre-commit"));
	assert.equal(runHook(join(hooksDir(dir), "pre-commit"), "").status, 0, "a deleted pilot hook is skipped, as git skips it");
	assert.equal(existsSync(join(dir, ".githooks", "pre-push")), true);
});

test("removes a managed hook git no longer reads and rewrites a stale managed one, saying so (seed-pre-push-hook-shim)", async () => {
	const legacy = '#!/bin/sh\n# nosedive-managed\nexec npx -y nosedive@2026.1.1 _pre-push.hook "$@"\n';
	const dir = pilotRepo("seed-hook-legacy", ".git/hooks/pre-push", legacy);
	assert.match(ok(await run(["seed"], dir)), /Removed managed nosedive pre-push hook: /);
	assert.equal(existsSync(join(dir, ".git", "hooks", "pre-push")), false);
	assert.equal(readFileSync(join(hooksDir(dir), "pre-push"), "utf8"), SHIM, "no pilot hook, so the plain shim");
	// Legacy had claimed the path itself: its pinned shim there is rewritten, quietly.
	writeFileSync(join(hooksDir(dir), "pre-push"), legacy);
	assert.equal(ok(await run(["seed"], dir)), `${basename(dir)} is already seeded`);
	assert.equal(readFileSync(join(hooksDir(dir), "pre-push"), "utf8"), SHIM);
	assert.equal(readFileSync(join(hooksDir(dir), "pre-push")).includes(Buffer.from("\r")), false);
	// A shim pinned by an older core is re-pinned, quietly, when a newer one seeds: upgrading means seeding again.
	writeFileSync(join(hooksDir(dir), "pre-push"), '#!/bin/sh\n# nosedive-managed\nexec npx -y nosedive@2026.1.1-1 pre-push.hook "$@"\n');
	assert.equal(ok(await run(["seed"], dir)), `${basename(dir)} is already seeded`);
	assert.equal(readFileSync(join(hooksDir(dir), "pre-push"), "utf8"), SHIM);
});

test("the gate runs the nosedive that seeded: a published one pinned by its npm version, any other where it lies", () => {
	const at = (dir: string, file: string, text: string) => {
		mkdirSync(join(dir, dirname(file)), { recursive: true });
		writeFileSync(join(dir, file), text);
		return pathToFileURL(join(dir, file)).href;
	};
	const published = tempDir("gate-published");
	at(published, "package.json", JSON.stringify({ name: "nosedive", version: "2026.11.16-1" }));
	const url = at(published, "dist/core.js", "");
	at(published, "dist/cli.js", "");
	assert.deepEqual(prePushGate({ version: "build", url }), { command: 'npx -y nosedive@2026.11.16-1 pre-push.hook "$@"' }, "npm serves it, so a fresh clone needs no checkout of core");
	const built = tempDir("gate-built");
	at(built, "package.json", JSON.stringify({ name: "nosedive-core", version: "0.0.0" }));
	const builtUrl = at(built, "dist/core.js", "");
	const cli = join(built, "dist", "cli.js");
	at(built, "dist/cli.js", "");
	assert.deepEqual(prePushGate({ version: "build", url: builtUrl }), { command: `node '${cli.replace(/\\/g, "/")}' pre-push.hook "$@"`, launcher: cli }, "a build npm cannot serve runs its own cli");
	assert.match(prePushGate(core).command, /^node --disable-warning=ExperimentalWarning '.*\/scripts\/dev\.mjs' pre-push\.hook "\$@"$/, "a source run runs the source");
	assert.match(posix(prePushGate(core).launcher!), /\/scripts\/dev\.mjs$/);
	assert.deepEqual(prePushGate({ version: "lost" }), { command: 'npx -y nosedive@lost pre-push.hook "$@"' });
});

test("a hook whose launcher is gone refuses the push and says to seed again (pre-push-hook-missing-launcher)", async () => {
	const dir = gitRepo("seed-hook-gone");
	ok(await run(["seed"], dir));
	const hook = join(hooksDir(dir), "pre-push");
	// The source checkout cannot be moved under the suite, so the hook is pointed at one that has gone.
	const gone = posix(join(tempDir("seed-hook-gone-core"), "scripts", "dev.mjs"));
	writeFileSync(hook, readFileSync(hook, "utf8").replaceAll(posix(GATE.launcher!), gone));
	const result = runHook(hook, "refs/heads/a 1 refs/heads/a 2\n");
	assert.equal(result.status, 1);
	assert.equal(result.stderr, `nosedive: ${gone} is gone; run nosedive seed to re-point this pre-push hook\n`);
});

test("the hook a source seed places runs for real: its push reaches the gate, which passes", async () => {
	const dir = gitRepo("seed-hook-real");
	ok(await run(["seed"], dir));
	const remote = tempDir("seed-hook-remote");
	git(["init", "-q", "--bare", remote], dir);
	git(["remote", "add", "origin", remote], dir);
	// The stub npx is no help here: the source gate runs node, as a pilot's push would.
	const push = spawnSync("git", ["push", "-q", "origin", "HEAD:refs/heads/main"], { cwd: dir, encoding: "utf8" });
	assert.equal(push.status, 0, push.stderr);
});
