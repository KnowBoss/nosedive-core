import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import type { Cape, Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335480c776ba8945020d0af333eb as mintUuid } from "./i01a1335480c776ba8945020d0af333eb.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import { i01a17fba20d673c5b8dd8551943369a2 as removeDock } from "./i01a17fba20d673c5b8dd8551943369a2.ts";
import { i01a2a3ff34b9788ba83288ff73a46a80 as resolveStore, pushStore, storeBindings, storeDockHolds } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
import { ghExecutable, i2ad51e44911157dcaa786f704ebca29d as bind } from "./i2ad51e44911157dcaa786f704ebca29d.ts";
import { id4fffd161d5b5695bda1de876e659459 as stores } from "./id4fffd161d5b5695bda1de876e659459.ts";
import { i2f62d65a0fbe5b9eb6398c40048037a6 as unbind } from "./i2f62d65a0fbe5b9eb6398c40048037a6.ts";
import { if4f0817c25635463a08bfe9c12671274 as reset } from "./if4f0817c25635463a08bfe9c12671274.ts";
import { bareGit, commitAll, git, gitRepo, tempDir } from "../test/harness.ts";

const cape: Cape = { id: mintUuid(), name: "test-cape", shortName: "app", commit: "test", version: "test", minimumCore: "1", docs: {}, index: {}, kinds: {}, stores: [{ name: "data", kind: "kb", purpose: "test data" }, { name: "other", kind: "kb", purpose: "other data" }] };
const core: Cape = { ...cape, id: mintUuid(), name: "nosedive-core", shortName: "core", stores: [] };

function bareRemote(label: string, files: Record<string, string> = {}): string {
	const source = gitRepo(`${label}-source`);
	commitAll(source, Object.keys(files).length ? files : { ".keep": "\n" });
	const remote = join(tempDir(label), "remote.git");
	git(["clone", "-q", "--bare", source, remote], dirname(remote));
	return remote;
}

function fixture(label: string, binding: string | { repo: string; folder: string } | undefined, remote = bareRemote(label)) {
	const dir = tempDir(`${label}-hero`), id = mintUuid(), root = mintUuid(), repo = mintUuid();
	mkdirSync(join(dir, ".nosedive", "repos"), { recursive: true }); mkdirSync(join(dir, "kb"), { recursive: true });
	const stores = binding === undefined ? "" : `stores:\n  app/data: ${typeof binding === "string" ? binding : `\n    repo: ${binding.repo}\n    folder: ${binding.folder}`}\n`;
	writeFileSync(join(dir, ".nosedive", "config.yaml"), `id: ${id}\nroots:\n  - kb/${root}.md\n${stores}`);
	writeFileSync(join(dir, "kb", `${root}.md`), `---\nkind: hero\nid: ${root}\nname: scratch\n---\n`);
	writeFileSync(join(dir, ".nosedive", "repos", `${repo}.md`), `---\nkind: repo\nid: ${repo}\nname: data\nmeta:\n  visibility: private\n  remotes:\n    origin: ${JSON.stringify(remote)}\n---\n`);
	const lines: string[] = []; const ctx = { cwd: dir, out: (line: string) => lines.push(line), err: (line: string) => lines.push(line), stdin: async () => "yes", capes: [core, cape] } satisfies Ctx;
	return { dir, id, repo, remote, ctx, lines };
}

function addRepo(f: ReturnType<typeof fixture>, name: string, remote: string, visibility: "private" | "public" = "private"): string {
	const id = mintUuid();
	writeFileSync(join(f.dir, ".nosedive", "repos", `${id}.md`), `---\nkind: repo\nid: ${id}\nname: ${name}\nmeta:\n  visibility: ${visibility}\n  remotes:\n    origin: ${JSON.stringify(remote)}\n---\n`);
	return id;
}

test("live save scopes a commit to the store and pushes main", async () => {
	const f = fixture("store-live", "data"); const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true });
	assert.equal(resolved.mode, "live"); writeFileSync(join(resolved.dir, "one.md"), "one\n");
	const outcome = await resolved.save("save one"); assert.deepEqual([outcome.kind, outcome.code], ["pushed", 0]); assert.match(outcome.line, /^pushed 1 save\(s\) to data\/main$/);
	const check = tempDir("store-live-check"); git(["clone", "-q", f.remote, check], dirname(check));
	assert.equal(readFileSync(join(check, "app", "data", "one.md"), "utf8"), "one\n");
	const nothing = await resolved.save("nothing"); assert.deepEqual([nothing.kind, nothing.code], ["nothing", 10]); assert.match(nothing.line, /^nothing to save in /);
});

test("an interrupted save and half-written binding recover on stores:push with nothing lost", async () => {
	const f = fixture("store-offline", "data"); const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true });
	const offline = `${f.remote}.offline`; renameSync(f.remote, offline); writeFileSync(join(resolved.dir, "offline.md"), "held\n");
	const held = await resolved.save("offline"); assert.deepEqual([held.kind, held.code], ["held", 11]); assert.match(held.line, /^committed, push held \(1 unpushed\):/); assert.equal(git(["status", "--porcelain"], join(resolved.dir, "..", "..")), "");
	const config = join(f.dir, ".nosedive", "config.yaml"), complete = readFileSync(config, "utf8"); writeFileSync(config, `${complete}stores: [`); assert.throws(() => resolveStore(cape, "data", { ctx: f.ctx, quiet: true })); writeFileSync(config, complete);
	renameSync(offline, f.remote); const pushed = await pushStore(cape, "data", f.ctx); assert.equal(pushed.code, 0);
	const check = tempDir("store-offline-check"); git(["clone", "-q", f.remote, check], dirname(check));
	assert.equal(readFileSync(join(check, "app", "data", "offline.md"), "utf8"), "held\n");
});

test("a rebase conflict stops, aborts and leaves the local save held", async () => {
	const remote = bareRemote("store-conflict", { "app/data/same.md": "base\n" }); const f = fixture("store-conflict", "data", remote);
	const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }); writeFileSync(join(resolved.dir, "same.md"), "local\n");
	const other = tempDir("store-conflict-other"); git(["clone", "-q", remote, other], dirname(other)); git(["config", "user.name", "Other"], other); git(["config", "user.email", "other@example.com"], other);
	writeFileSync(join(other, "app", "data", "same.md"), "remote\n"); git(["add", "-A"], other); git(["commit", "-qm", "remote"], other); git(["push", "-q", "origin", "main"], other);
	const outcome = await resolved.save("local"); assert.deepEqual([outcome.kind, outcome.code], ["conflict", 12]); assert.match(outcome.line, /^conflict, save stopped: /); assert.deepEqual(outcome.kind === "conflict" ? outcome.files : [], ["app/data/same.md"]);
	const dock = join(resolved.dir, "..", ".."); assert.equal(git(["status", "--porcelain"], dock), ""); assert.equal(git(["rev-list", "--count", "origin/main..HEAD"], dock), "1");
});

test("demo is isolated behind a local bare remote and can be forced over a binding", async () => {
	const f = fixture("store-demo", undefined); const demo = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }); assert.equal(demo.mode, "demo");
	writeFileSync(join(demo.dir, "try.md"), "demo\n"); assert.equal((await demo.save("demo")).code, 0);
	const remote = git(["remote", "get-url", "origin"], demo.dir); assert.ok(remote.startsWith(join(process.env.NOSEDIVE_USER_DIR!, "demo"))); assert.equal(bareGit(["rev-parse", "--is-bare-repository"], remote), "true");
	const demoRoot = dirname(demo.dir); await reset("app/data", f.ctx); assert.equal(existsSync(demoRoot), false);
	const live = fixture("store-forced", "data"); process.env.NOSEDIVE_DEMO = "1";
	try { const forced = resolveStore(cape, "data", { ctx: live.ctx, quiet: true }); assert.equal(forced.mode, "demo"); assert.equal(forced.forced, true); } finally { delete process.env.NOSEDIVE_DEMO; }
});

test("NOSEDIVE_REQUIRE_LIVE and stores --live refuse demo with the bind command", async () => {
	const f = fixture("store-live-required", undefined);
	process.env.NOSEDIVE_REQUIRE_LIVE = "1";
	try {
		assert.throws(() => resolveStore(cape, "data", { ctx: f.ctx, quiet: true }), /app\/data is demo at .*; run nosedive stores:bind app\/data <repo doc>/);
	} finally {
		delete process.env.NOSEDIVE_REQUIRE_LIVE;
	}
	await assert.rejects(stores(true, f.ctx), /app\/data is demo at .*; run nosedive stores:bind app\/data <repo doc>/);
});

test("stores:bind creates private, gates public and rebind, and leaves old and demo data in place", async () => {
	const created = fixture("bind-create", undefined), createdRemote = bareRemote("bind-create-made");
	await assert.rejects(bind("app/data", "made", { create: true, public: true, rebind: false }, created.ctx), /--create always makes a private repo/);
	const stub = tempDir("bind-gh"), calls = join(stub, "calls.txt");
	const ghStub = join(stub, process.platform === "win32" ? "gh.exe" : "gh");
	copyFileSync(process.execPath, ghStub);
	const preload = join(stub, "gh-stub.cjs");
	writeFileSync(preload, `const fs = require("node:fs");\nconst path = require("node:path");\nconst args = [path.basename(process.argv[1] || ""), ...process.argv.slice(2)];\nfs.appendFileSync(${JSON.stringify(calls)}, args.join(" ") + "\\n");\nif (args[0] === "repo" && args[1] === "view") process.stdout.write(${JSON.stringify(`${createdRemote}\n`)});\nprocess.exit(0);\n`);
	const oldGh = process.env.NOSEDIVE_GH, oldNodeOptions = process.env.NODE_OPTIONS;
	try {
		process.env.NOSEDIVE_GH = "gh"; assert.throws(() => ghExecutable(), /must be an absolute path/);
		delete process.env.NOSEDIVE_GH; assert.throws(() => ghExecutable(), /refusing to run gh under the test runner/);
		process.env.NOSEDIVE_GH = join(tmpdir(), "..", "outside-gh"); assert.throws(() => ghExecutable(), /refusing to run gh under the test runner/);
		process.env.NOSEDIVE_GH = ghStub;
		process.env.NODE_OPTIONS = `--require=${preload}`;
		await bind("app/data", "made", { create: true, public: false, rebind: false }, created.ctx);
	} finally {
		if (oldGh === undefined) delete process.env.NOSEDIVE_GH; else process.env.NOSEDIVE_GH = oldGh;
		if (oldNodeOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = oldNodeOptions;
	}
	assert.match(readFileSync(calls, "utf8"), /^repo create made --private\r?\nrepo view made --json sshUrl --jq \.sshUrl/m);
	const made = join(created.dir, ".nosedive", "repos");
	const madeFile = readdirSync(made).find((file) => readFileSync(join(made, file), "utf8").includes("name: made"));
	assert.ok(madeFile);
	assert.match(readFileSync(join(made, madeFile), "utf8"), /visibility: private/);

	const publicRepo = fixture("bind-public", undefined), publicRemote = bareRemote("bind-public-remote");
	addRepo(publicRepo, "public-data", publicRemote, "public");
	await assert.rejects(bind("app/data", "public-data", { create: false, public: false, rebind: false }, publicRepo.ctx), /is public; rerun with --public/);
	await bind("app/data", "public-data", { create: false, public: true, rebind: false }, publicRepo.ctx);

	const rebound = fixture("bind-rebind", "data"), live = resolveStore(cape, "data", { ctx: rebound.ctx, quiet: true });
	writeFileSync(join(live.dir, "kept.md"), "old data\n"); assert.equal((await live.save("old data")).code, 0);
	const nextRemote = bareRemote("bind-rebind-next"); addRepo(rebound, "next", nextRemote);
	await assert.rejects(bind("app/data", "next", { create: false, public: false, rebind: false }, rebound.ctx), /use --rebind/);
	await bind("app/data", "next", { create: false, public: false, rebind: true }, rebound.ctx);
	const oldCheck = tempDir("bind-rebind-old-check"); git(["clone", "-q", rebound.remote, oldCheck], dirname(oldCheck));
	assert.equal(readFileSync(join(oldCheck, "app", "data", "kept.md"), "utf8"), "old data\n");

	const demo = fixture("bind-demo-warning", undefined); const demoStore = resolveStore(cape, "data", { ctx: demo.ctx, quiet: true });
	writeFileSync(join(demoStore.dir, "stays.md"), "demo data\n"); assert.equal((await demoStore.save("demo data")).code, 0);
	demo.ctx.stdin = async () => "no";
	await assert.rejects(bind("app/data", "data", { create: false, public: false, rebind: false }, demo.ctx), /binding cancelled/);
	assert.ok(demo.lines.some((line) => line.includes(`demo data stays at ${join(process.env.NOSEDIVE_USER_DIR!, "demo", demo.id, "app", "data")}`)));
	assert.equal(readFileSync(join(demoStore.dir, "stays.md"), "utf8"), "demo data\n");
	demo.ctx.stdin = async () => "yes";
	await bind("app/data", "data", { create: false, public: false, rebind: false }, demo.ctx);
	assert.equal(readFileSync(join(demoStore.dir, "stays.md"), "utf8"), "demo data\n");
});

test("stores:bind finds demo data under ~/.nosedive when NOSEDIVE_USER_DIR is unset", async () => {
	const saved = { user: process.env.NOSEDIVE_USER_DIR, home: process.env.HOME, profile: process.env.USERPROFILE }, home = tempDir("bind-demo-home");
	delete process.env.NOSEDIVE_USER_DIR; process.env.HOME = home; process.env.USERPROFILE = home;
	try {
		const demo = fixture("bind-demo-home-dir", undefined); const demoStore = resolveStore(cape, "data", { ctx: demo.ctx, quiet: true });
		const root = join(home, ".nosedive", "demo", demo.id, "app", "data");
		assert.ok(demoStore.dir.startsWith(root));
		writeFileSync(join(demoStore.dir, "stays.md"), "demo data\n"); assert.equal((await demoStore.save("demo data")).code, 0);
		demo.ctx.stdin = async () => "no";
		await assert.rejects(bind("app/data", "data", { create: false, public: false, rebind: false }, demo.ctx), /binding cancelled/);
		assert.ok(demo.lines.some((line) => line.includes(`demo data stays at ${root}`)));
		assert.equal(storeBindings(findBridge(demo.dir)!)["app/data"], undefined);
		demo.ctx.stdin = async () => "yes";
		await bind("app/data", "data", { create: false, public: false, rebind: false }, demo.ctx);
		assert.equal(storeBindings(findBridge(demo.dir)!)["app/data"]?.repo, "data");
	} finally {
		for (const [name, value] of [["NOSEDIVE_USER_DIR", saved.user], ["HOME", saved.home], ["USERPROFILE", saved.profile]] as const) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
	}
});

test("two stores share one repo without staging each other and folder dot gets its own repo", async () => {
	const f = fixture("store-shared", "data"); const config = join(f.dir, ".nosedive", "config.yaml");
	writeFileSync(config, `${readFileSync(config, "utf8")}  app/other:\n    repo: data\n    folder: app/other\n`);
	assert.deepEqual(Object.keys(storeBindings(readRepoConfig(f.dir)!)).sort(), ["app/data", "app/other"]);
	const first = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }), second = resolveStore(cape, "other", { ctx: f.ctx, quiet: true });
	writeFileSync(join(first.dir, "first.md"), "first\n"); writeFileSync(join(second.dir, "second.md"), "second\n"); assert.equal((await first.save("first only")).code, 0);
	const check = tempDir("store-shared-check"); git(["clone", "-q", f.remote, check], dirname(check)); assert.equal(existsSync(join(check, "app", "other", "second.md")), false); assert.equal((await second.save("second")).code, 0);
	writeFileSync(config, readFileSync(config, "utf8").replace("folder: app/other", "folder: app/data/nested")); assert.throws(() => storeBindings(readRepoConfig(f.dir)!), /overlap/);
	const own = fixture("store-own", { repo: "data", folder: "." }); assert.equal(storeBindings(readRepoConfig(own.dir)!) ["app/data"]!.folder, "."); assert.equal(resolveStore(cape, "data", { ctx: own.ctx, quiet: true }).folder, ".");
});

test("a broken binding is a hard error and an old reader ignores stores", () => {
	const broken = fixture("store-broken", "missing"); assert.throws(() => resolveStore(cape, "data", { ctx: broken.ctx, quiet: true }), /broken store binding: no repo doc missing/);
	const old = fixture("store-downgrade", undefined); const config = join(old.dir, ".nosedive", "config.yaml"); writeFileSync(config, `${readFileSync(config, "utf8")}stores:\n  app/data: data\nunknown-new-field: true\n`);
	assert.equal(readRepoConfig(old.dir)!.id, old.id); assert.equal(storeBindings(readRepoConfig(old.dir)!) ["app/data"]!.repo, "data");
});

test("reset and unbind refuse live data, and dock tidy/remove keeps a store dock with an unpushed save", async () => {
	const f = fixture("store-refusals", "data"); await assert.rejects(reset("app/data", f.ctx), /is live in repo data/);
	const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }), offline = `${f.remote}.offline`; renameSync(f.remote, offline); writeFileSync(join(resolved.dir, "held.md"), "held\n");
	assert.equal((await resolved.save("held")).code, 11);
	const dockDir = join(resolved.dir, "..", "..");
	assert.equal(storeDockHolds(dockDir), "1 unpushed store save(s)", "dock tidy/remove sees the held save and must keep the dock");
	renameSync(offline, f.remote);
	const removing = { ...findBridge(f.dir)!, workspace: dirname(dockDir) };
	assert.throws(() => removeDock(removing, { fm: { name: basename(dockDir) } }, f.ctx), /has commits origin does not have, so it stays/);
	assert.ok(existsSync(dockDir), "dock refusal leaves the held store dock in place");
	await assert.rejects(unbind("app/data", f.ctx), /holds 1 unpushed store save/);
});
