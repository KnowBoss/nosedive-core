import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { Cape, Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335480c776ba8945020d0af333eb as mintUuid } from "./i01a1335480c776ba8945020d0af333eb.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import { i01a2a3ff34b9788ba83288ff73a46a80 as resolveStore, pushStore, storeBindings } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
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

test("live save scopes a commit to the store and pushes main", async () => {
	const f = fixture("store-live", "data"); const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true });
	assert.equal(resolved.mode, "live"); writeFileSync(join(resolved.dir, "one.md"), "one\n");
	const outcome = await resolved.save("save one"); assert.equal(outcome.code, 0); assert.match(outcome.line, /^pushed 1 save\(s\) to data\/main$/);
	const check = tempDir("store-live-check"); git(["clone", "-q", f.remote, check], dirname(check));
	assert.equal(readFileSync(join(check, "app", "data", "one.md"), "utf8"), "one\n");
	assert.equal((await resolved.save("nothing" )).code, 10);
});

test("offline save is held cleanly and stores:push catches up", async () => {
	const f = fixture("store-offline", "data"); const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true });
	const offline = `${f.remote}.offline`; renameSync(f.remote, offline); writeFileSync(join(resolved.dir, "offline.md"), "held\n");
	const held = await resolved.save("offline"); assert.equal(held.code, 11); assert.match(held.line, /^committed, push held \(1 unpushed\):/); assert.equal(git(["status", "--porcelain"], join(resolved.dir, "..", "..")), "");
	const config = join(f.dir, ".nosedive", "config.yaml"), complete = readFileSync(config, "utf8"); writeFileSync(config, `${complete}stores: [`); assert.throws(() => resolveStore(cape, "data", { ctx: f.ctx, quiet: true })); writeFileSync(config, complete);
	renameSync(offline, f.remote); const pushed = await pushStore(cape, "data", f.ctx); assert.equal(pushed.code, 0);
});

test("a rebase conflict stops, aborts and leaves the local save held", async () => {
	const remote = bareRemote("store-conflict", { "app/data/same.md": "base\n" }); const f = fixture("store-conflict", "data", remote);
	const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }); writeFileSync(join(resolved.dir, "same.md"), "local\n");
	const other = tempDir("store-conflict-other"); git(["clone", "-q", remote, other], dirname(other)); git(["config", "user.name", "Other"], other); git(["config", "user.email", "other@example.com"], other);
	writeFileSync(join(other, "app", "data", "same.md"), "remote\n"); git(["add", "-A"], other); git(["commit", "-qm", "remote"], other); git(["push", "-q", "origin", "main"], other);
	const outcome = await resolved.save("local"); assert.equal(outcome.code, 12); assert.deepEqual(outcome.kind === "conflict" ? outcome.files : [], ["app/data/same.md"]);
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

test("reset refuses live data and unbind refuses a held save", async () => {
	const f = fixture("store-refusals", "data"); await assert.rejects(reset("app/data", f.ctx), /is live in repo data/);
	const resolved = resolveStore(cape, "data", { ctx: f.ctx, quiet: true }), offline = `${f.remote}.offline`; renameSync(f.remote, offline); writeFileSync(join(resolved.dir, "held.md"), "held\n");
	assert.equal((await resolved.save("held")).code, 11); await assert.rejects(unbind("app/data", f.ctx), /holds 1 unpushed store save/); renameSync(offline, f.remote);
});
