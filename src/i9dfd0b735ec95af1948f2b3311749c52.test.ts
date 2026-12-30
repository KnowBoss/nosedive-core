// dock <ref>
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { i9dfd0b735ec95af1948f2b3311749c52 as dock } from "./i9dfd0b735ec95af1948f2b3311749c52.ts";
import { bareGit, commitAll, dockHero, git, ok, registerRepo, run, tempDir } from "../test/harness.ts";
import { readProvenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";

const head = (dir: string) => git(["rev-parse", "HEAD"], dir);
const detached = (dir: string) => assert.equal(git(["rev-parse", "--abbrev-ref", "HEAD"], dir), "HEAD");

test("docks a hero by repo doc ID under the docking hero's ID, on a branch that tracks trunk", async () => {
	const { heroId, ids, origins, ctx, out, at, cache } = dockHero();
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], at("docked")), `${heroId}/dock`);
	assert.equal(head(at("docked")), head(origins.docked));
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], at("docked")), "origin/main");
	assert.equal(bareGit(["rev-parse", "--is-bare-repository"], cache(ids.docked)), "true");
	assert.ok(out.join("\n").startsWith(`${at("docked")}: on ${heroId}/dock at `));
});

test("docks a hero by a remote its repo doc names, and by its repo doc's name, refusing what names none", async () => {
	const { origins, ctx, at } = dockHero();
	await dock(`${origins.docked}.git/`, undefined, ctx);
	assert.equal(head(at("docked")), head(origins.docked));
	await dock("plain", undefined, ctx);
	assert.equal(head(at("plain")), head(origins.plain));
	await assert.rejects(dock("https://example.com/nobody/nothing", undefined, ctx), /no repo doc or doc of the hero's is https:\/\/example\.com\/nobody\/nothing/);
});

test("refuses a ref that names more than one repo doc, naming them", async () => {
	const { hero, ids, ctx } = dockHero();
	const path = join(hero, `.nosedive/repos/${ids.plain}.md`);
	writeFileSync(path, readFileSync(path, "utf8").replace("name: plain", "name: docked"));
	await assert.rejects(dock("docked", undefined, ctx), /docked names 2 repo docs, docked and docked: dock one by its quid/);
});

test("a repo doc can change its display name without changing its dock path", async () => {
	const { hero, ids, ctx, at, origins } = dockHero();
	await dock(ids.docked, undefined, ctx);
	const path = join(hero, `.nosedive/repos/${ids.docked}.md`);
	writeFileSync(path, readFileSync(path, "utf8").replace("name: docked", 'name: "../escape"'));
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(at("docked")), head(origins.docked));
	assert.equal(existsSync(join(dirname(at("docked")), "..", "escape")), false);
});

test("docks a repo whose trunk holds no hero read-only, detached at its trunk", async () => {
	const { ids, origins, ctx, out, at } = dockHero("cape");
	await dock(ids.docked, undefined, ctx);
	detached(at("docked"));
	assert.equal(head(at("docked")), head(origins.docked));
	assert.ok(out.join("\n").startsWith(`${at("docked")}: detached at origin/main `));
	assert.doesNotMatch(out.join("\n"), /nosedive seed/);
});

test("docks a feat's scopes read-only: one at its work branch, a hero at trunk, passing over a kind owner's entry", async () => {
	const { ids, origins, work, ctx, out, at } = dockHero();
	await dock(ids.feat, undefined, ctx);
	detached(at("plain"));
	assert.equal(head(at("plain")), work);
	detached(at("docked"));
	assert.equal(head(at("docked")), head(origins.docked));
	assert.ok(out.some((line) => line.startsWith(`${at("plain")}: detached at origin/work/plain `)));
	assert.ok(out.some((line) => line.startsWith(`${at("docked")}: detached at origin/main `)));
});

test("docks a feat's work branch the remote lacks at trunk, and says so", async () => {
	const { ids, origins, ctx, out, at } = dockHero();
	git(["branch", "-q", "-D", "work/plain"], origins.plain);
	await dock(ids.feat, undefined, ctx);
	assert.equal(head(at("plain")), head(origins.plain));
	assert.match(out.join("\n"), /plain's remote has no branch work\/plain, so it is docked at main/);
});

test("refuses a feat with no repo in its scopes, or a scope naming no repo doc", async () => {
	const { hero, ids, ctx } = dockHero();
	const path = join(hero, `kb/${ids.feat}.md`);
	const text = readFileSync(path, "utf8");
	writeFileSync(path, text.replace(/scopes:[\s\S]*?(?=---)/, ""));
	await assert.rejects(dock(ids.feat, undefined, ctx), /feat some-feat has no scopes naming a repo/);
	writeFileSync(path, text.replace(`- ${ids.docked}: {}`, `- ${ids.feat}: {}`));
	await assert.rejects(dock(ids.feat, undefined, ctx), new RegExp(`feat some-feat scopes ${ids.feat}, which is no repo doc of the hero's`));
});

test("moves a read-only dock's detached HEAD when docked again", async () => {
	const { ids, origins, ctx, at } = dockHero();
	await dock("plain", undefined, ctx);
	const tip = commitAll(origins.plain, { "more.md": "more\n" });
	await dock("plain", undefined, ctx);
	detached(at("plain"));
	assert.equal(head(at("plain")), tip);
	await dock(ids.feat, undefined, ctx);
	assert.equal(git(["rev-parse", "HEAD"], at("plain")), git(["rev-parse", "work/plain"], origins.plain));
});

test("refuses to move a dirty read-only dock, naming its files, and for a feat moves none", async () => {
	const { ids, origins, ctx, at } = dockHero("cape");
	await dock(ids.feat, undefined, ctx);
	const docked = head(at("docked"));
	const plain = head(at("plain"));
	writeFileSync(join(at("plain"), "README.md"), "changed\n");
	writeFileSync(join(at("plain"), "stray.txt"), "stray\n");
	commitAll(origins.docked, { "more.md": "more\n" });
	await assert.rejects(dock(ids.feat, undefined, ctx), /has changed or untracked files, so it was not moved: README\.md, stray\.txt/);
	assert.equal(head(at("docked")), docked);
	assert.equal(head(at("plain")), plain);
});

test("refuses a writable dock where a read-only one is wanted, and one on another branch than its dock branch", async () => {
	const { ids, ctx, at } = dockHero();
	await dock(ids.docked, undefined, ctx);
	await assert.rejects(dock(ids.feat, undefined, ctx), /is on \S+\/dock, not detached as a read-only dock is: move it first/);
	git(["checkout", "-q", "-b", "other"], at("docked"));
	await assert.rejects(dock(ids.docked, undefined, ctx), /is on other, not on \S+\/dock as a writable dock is: move it first/);
});

test("fast-forwards a hero dock already there, and refuses any other directory there", async () => {
	const { ids, origins, ctx, at } = dockHero();
	await dock(ids.docked, undefined, ctx);
	const tip = commitAll(origins.docked, { "more.md": "more\n" });
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(at("docked")), tip);

	mkdirSync(at("plain"), { recursive: true });
	await assert.rejects(dock(ids.plain, undefined, ctx), /is there already and is no dock of plain: move it first/);
	assert.equal(existsSync(join(at("plain"), ".git")), false);
});

test("a failed worktree add does not claim the dock branch for a repo doc sharing an origin", async () => {
	const { hero, heroId, ids, origins, ctx, at, cache } = dockHero();
	const other = await registerRepo(hero, "other", origins.docked);
	const otherDoc = join(hero, ".nosedive", "repos", `${other}.md`);
	writeFileSync(otherDoc, readFileSync(otherDoc, "utf8").replace("meta:\n", "meta:\n  trunk: stable\n"));
	git(["branch", "stable"], origins.docked);
	commitAll(origins.docked, { "main-only.md": "newer than stable\n" });
	await dock(ids.docked, "main", ctx);
	const dir = at("docked");
	const shared = cache(ids.docked);
	bareGit(["worktree", "lock", dir], shared);
	rmSync(dir, { recursive: true, force: true });
	await assert.rejects(dock(ids.docked, undefined, ctx), /cannot check docked out/);
	assert.equal(bareGit(["for-each-ref", "--format=%(refname)", `refs/heads/${heroId}/dock`], shared), "");
	assert.doesNotMatch(bareGit(["config", "--local", "--list"], shared), new RegExp(`branch\\.${heroId}/dock\\.|remote\\.nosedive-dock-${heroId}\\.`));
	await dock(other, undefined, ctx);
	const otherDock = join(dirname(dir), other);
	assert.equal(head(otherDock), git(["rev-parse", "stable"], origins.docked));
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], otherDock), "origin/stable");
	assert.equal(git(["config", `branch.${heroId}/dock.nosediveRepo`], otherDock), other);
});

test("a failed checkout claims ownership only if it attached the intended dock branch", async () => {
	const { heroId, ids, ctx, at } = dockHero();
	const dir = at("docked");
	const branch = `${heroId}/dock`;
	await dock(ids.docked, "main", ctx);
	git(["branch", heroId], dir); // Blocks creation of a ref under this name.
	await assert.rejects(dock(ids.docked, undefined, ctx), /cannot move .* onto/);
	detached(dir);
	assert.doesNotMatch(git(["config", "--local", "--list"], dir), /\.nosediverepo=/i);
	git(["branch", "-D", heroId], dir);
	const hooks = tempDir("dock-hooks");
	writeFileSync(join(hooks, "post-checkout"), "#!/bin/sh\necho 'fixture hook failed' >&2\nexit 1\n", { mode: 0o755 });
	git(["config", "core.hooksPath", hooks.replace(/\\/g, "/")], dir);
	const warnings: string[] = [];
	await dock(ids.docked, undefined, { ...ctx, err: (text) => void warnings.push(text) });
	assert.equal(git(["symbolic-ref", "HEAD"], dir), `refs/heads/${branch}`);
	assert.equal(git(["config", `branch.${branch}.nosediveRepo`], dir), ids.docked);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], dir), "origin/main");
	assert.match(warnings.join("\n"), /warning: .*fixture hook failed/);
});

test("docks to the same place from any branch of the docking hero, leaving the hero untouched", async () => {
	const { hero, heroId, ids, ctx, at } = dockHero();
	await dock(ids.docked, undefined, ctx);
	git(["checkout", "-q", "-b", "elsewhere"], hero);
	git(["checkout", "-q", "--detach"], hero);
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], at("docked")), `${heroId}/dock`);
	assert.equal(git(["status", "--porcelain", "--ignored"], hero), "");
});

test("a writable dock pushes to its namespaced branch and can rebase from trunk", async () => {
	const { heroId, ids, origins, ctx, at } = dockHero("base");
	await dock(ids.docked, undefined, ctx);
	const dir = at("docked");
	const trunk = head(origins.docked);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], dir), "origin/main");
	const mine = commitAll(dir, { "mine.md": "mine\n" });
	git(["push", "-q"], dir);
	assert.equal(head(origins.docked), trunk);
	assert.equal(git(["rev-parse", `nosedive/${heroId}/dock`], origins.docked), mine);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{push}"], dir), `origin/nosedive/${heroId}/dock`);

	const tip = commitAll(origins.docked, { "more.md": "more\n" });
	git(["pull", "-q", "--rebase"], dir);
	assert.equal(git(["rev-parse", "HEAD^"], dir), tip);
	assert.equal(readFileSync(join(dir, "mine.md"), "utf8"), "mine\n");
});

test("re-creating a removed ID dock after a case change recovers its local branch, then its published branch", async () => {
	const { hero, heroId, ids, origins, ctx, at, cache } = dockHero();
	const branch = `${heroId}/dock`;
	const dir = at("docked");
	const shared = cache(ids.docked);
	await dock(ids.docked, undefined, ctx);
	const published = commitAll(dir, { "published.md": "published\n" });
	git(["push", "-q"], dir);
	const local = commitAll(dir, { "local.md": "not pushed yet\n" });
	bareGit(["worktree", "remove", dir], shared);
	bareGit(["pack-refs", "--all"], shared);
	const config = join(hero, ".nosedive/config.yaml");
	writeFileSync(config, readFileSync(config, "utf8").replace(`id: ${heroId}`, `id: ${heroId.toUpperCase()}`));
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(dir), local);
	assert.equal(git(["symbolic-ref", "HEAD"], dir), `refs/heads/${branch}`);
	git(["push", "-q"], dir);
	assert.equal(git(["rev-parse", `refs/heads/nosedive/${branch}`], origins.docked), local);

	bareGit(["worktree", "remove", dir], shared);
	bareGit(["branch", "-D", branch], shared);
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(dir), local);
	assert.equal(git(["rev-parse", "HEAD^"], dir), published);
	assert.equal(git(["symbolic-ref", "HEAD"], dir), `refs/heads/${branch}`);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{push}"], dir), `origin/nosedive/${branch}`);
});

test("a dock keeps origin's explicit push URL even when pushInsteadOf matches it", async () => {
	const { heroId, ids, ctx, at } = dockHero();
	await dock(ids.docked, "main", ctx);
	const dir = at("docked");
	const endpoint = "fixture:push/repo";
	git(["config", "remote.origin.pushurl", endpoint], dir);
	git(["config", "url.rewritten:.pushInsteadOf", "fixture:"], dir);
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["remote", "get-url", "--push", `nosedive-dock-${heroId}`], dir), endpoint);
});

test("a dock mirrors ordered raw URL lists and drops stale explicit push URLs on reconfiguration", async () => {
	const { hero, heroId, ids, ctx, at } = dockHero();
	const secondary = join(tempDir("dock-multi-url"), "checkout");
	git(["worktree", "add", "-q", "--detach", secondary], hero);
	await dock(ids.docked, undefined, ctx);
	const dir = at("docked");
	const remote = `nosedive-dock-${heroId}`;
	const origin = git(["config", "remote.origin.url"], dir);
	git(["config", "--add", "remote.origin.url", "fixture:alternate"], dir);
	git(["config", "url.once:.insteadOf", "fixture:"], dir);
	git(["config", "url.twice:.insteadOf", "once:"], dir);
	git(["config", "--add", "remote.origin.pushurl", "fixture:one"], dir);
	git(["config", "--add", "remote.origin.pushurl", "fixture:two"], dir);
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["config", "--get-all", `remote.${remote}.url`], dir), `${origin}\nfixture:alternate`);
	assert.equal(git(["config", "--get-all", `remote.${remote}.pushurl`], dir), "fixture:one\nfixture:two");
	assert.equal(git(["remote", "get-url", "--push", "--all", remote], dir), "once:one\nonce:two");
	const discovery = await run(["dock", ids.docked], secondary);
	assert.equal(discovery.code, 0, discovery.err);
	assert.equal(discovery.out, dir);
	assert.match(discovery.err, /was not fast-forwarded/);

	git(["config", "--unset-all", "remote.origin.pushurl"], dir);
	git(["config", "--unset-all", "remote.origin.url", "^fixture:"], dir);
	git(["config", "url.push:.pushInsteadOf", origin], dir);
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["config", "--get-all", `remote.${remote}.url`], dir), origin);
	assert.equal(spawnSync("git", ["config", "--get-all", `remote.${remote}.pushurl`], { cwd: dir }).status, 1);
	assert.equal(git(["remote", "get-url", "--push", "--all", remote], dir), "push:");
});

test("an official dock can dock its own data repo", async () => {
	const { hero, ids, origins, ctx, at, user, dockedId } = dockHero();
	const dataId = await registerRepo(origins.docked, "data", origins.plain);
	commitAll(origins.plain, {
		".nosedive/config.yaml": `id: ${dataId}\nroots:\n  - kb/${dataId}.md\n`,
		[`kb/${dataId}.md`]: `---\nkind: base\nid: ${dataId}\nname: data\n---\n`,
	});
	commitAll(origins.docked, {});
	await dock(ids.docked, undefined, ctx);
	git(["config", "--add", "remote.origin.url", "fixture:alternate"], at("docked"));
	const dev = fileURLToPath(new URL("../scripts/dev.mjs", import.meta.url));
	const result = spawnSync(process.execPath, [dev, "dock", "data"], {
		cwd: hero, env: { ...process.env, NOSEDIVE_HERO: at("docked") }, encoding: "utf8",
	});
	assert.equal(result.status, 0, result.stderr);
	const data = join(user, "docks", dockedId, dataId);
	assert.equal(head(data), head(origins.plain));
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], data), `${dockedId}/dock`);
});

test("another worktree can only discover its hero's existing docks", async () => {
	const { hero, ids, origins, ctx, at } = dockHero();
	const secondary = join(tempDir("dock-secondary"), "checkout");
	git(["worktree", "add", "-qb", "work/other", secondary], hero);
	const missing = await run(["dock", "docked"], secondary);
	assert.notEqual(missing.code, 0);
	assert.match(missing.err, /cannot dock docked from/);
	assert.equal(existsSync(at("docked")), false);

	await dock(ids.docked, undefined, ctx);
	const before = head(at("docked"));
	commitAll(origins.docked, { "remote.md": "new\n" });
	const existing = await run(["dock", "docked"], secondary);
	assert.equal(existing.code, 0, existing.err);
	assert.equal(existing.out, at("docked"));
	assert.match(existing.err, /was not fast-forwarded from this worktree/);
	assert.equal(head(at("docked")), before);
	assert.equal(git(["rev-parse", "origin/main"], at("docked")), before);
});

test("another worktree discovers an ID dock whose origin is relative to the main checkout", async () => {
	const { hero, heroId, user, origins, ctx } = dockHero();
	const id = await registerRepo(hero, "relative", relative(hero, origins.docked).replace(/\\/g, "/"));
	commitAll(hero, {});
	const secondary = join(tempDir("dock-relative"), "checkout");
	git(["worktree", "add", "-q", "--detach", secondary], hero);
	await dock(id, undefined, ctx);
	const dir = join(user, "docks", heroId, id);
	const before = head(dir);
	commitAll(origins.docked, { "remote.md": "new\n" });
	const existing = await run(["dock", id], secondary);
	assert.equal(existing.code, 0, existing.err);
	assert.equal(existing.out, dir);
	assert.match(existing.err, /was not fast-forwarded from this worktree/);
	assert.equal(git(["rev-parse", "origin/main"], dir), before);
	git(["config", "remote.origin.url", origins.plain], dir);
	const tampered = await run(["dock", id], secondary);
	assert.notEqual(tampered.code, 0);
	assert.match(tampered.err, /cannot dock relative from/);
});

test("a sibling discovers a nested relative-origin dock only through its official writable checkout", async () => {
	const { hero, ids, origins, ctx, at, user, dockedId, heroId } = dockHero();
	const parentId = "abCDef12-3456-7890-abcd-1234567890ef";
	const official = join(user, "docks", parentId.toLowerCase(), ids.docked);
	const rel = relative(official, origins.plain);
	const id = await registerRepo(origins.docked, "nested", rel.replace(/\\/g, "/"));
	commitAll(origins.docked, {});
	await dock(ids.docked, undefined, ctx);
	// Another official checkout shares the cache, but its local config is temporarily invalid.
	writeFileSync(join(at("docked"), ".nosedive/config.yaml"), "roots: [");
	const config = join(hero, ".nosedive/config.yaml");
	writeFileSync(config, readFileSync(config, "utf8").replace(`id: ${heroId}`, `id: ${parentId}`));
	await dock(ids.docked, undefined, ctx);
	const branch = `${parentId}/dock`;
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], official), branch);
	assert.equal(git(["config", `remote.nosedive-dock-${parentId}.push`], official), `refs/heads/${branch}:refs/heads/nosedive/${branch}`);
	git(["config", `branch.${branch}.nosediveRepo`, ids.docked.toUpperCase()], official);
	const sibling = join(tempDir("dock-sibling"), "a", "b", "c", "d", "checkout");
	assert.notEqual(join(sibling, rel), origins.plain);
	git(["worktree", "add", "-q", "--detach", sibling], official);
	const siblingConfig = join(sibling, ".nosedive/config.yaml");
	writeFileSync(siblingConfig, readFileSync(siblingConfig, "utf8").replace(`id: ${dockedId}`, `id: ${dockedId.toUpperCase()}`));
	await dock(id, undefined, { ...ctx, cwd: official });
	const nested = join(user, "docks", dockedId, id);
	const before = head(nested);
	commitAll(origins.plain, { "later.md": "later\n" });
	const existing = await run(["dock", id], sibling);
	assert.equal(existing.code, 0, existing.err);
	assert.equal(existing.out, nested);
	assert.match(existing.err, /was not fast-forwarded/);
	assert.equal(head(nested), before);
	assert.equal(git(["rev-parse", "origin/main"], nested), before);
	writeFileSync(config, readFileSync(config, "utf8").replace(`id: ${parentId}`, `id: ${parentId.toLowerCase()}`));
	git(["config", "--unset", `branch.${branch}.pushRemote`], official);
	const tip = commitAll(origins.docked, { "parent-update.md": "new\n" });
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(official), tip);
	assert.equal(git(["symbolic-ref", "HEAD"], official), `refs/heads/${branch}`);
	assert.equal(git(["config", `branch.${branch}.pushRemote`], official), `nosedive-dock-${parentId}`);
	git(["config", "--unset", `branch.${branch}.nosediveRepo`], official);
	await assert.rejects(dock(id, undefined, { ...ctx, cwd: sibling }), /cannot dock nested from/);
});

test("keeps an existing name-based dock and updates its push target", async () => {
	const { heroId, ids, origins, ctx, at, user, cache } = dockHero();
	await dock(ids.docked, undefined, ctx);
	const legacy = join(user, "docks", "some-hero", "docked");
	mkdirSync(dirname(legacy), { recursive: true });
	bareGit(["worktree", "move", at("docked"), legacy], cache(ids.docked));
	bareGit(["config", "--unset", `branch.${heroId}/dock.pushRemote`], cache(ids.docked));
	const local = commitAll(legacy, { "local.md": "local\n" });
	const before = head(origins.docked);
	await dock(ids.docked, undefined, ctx);
	assert.equal(head(legacy), local);
	assert.equal(existsSync(at("docked")), false);
	git(["push", "-q"], legacy);
	assert.equal(head(origins.docked), before);
	assert.equal(git(["rev-parse", `nosedive/${heroId}/dock`], origins.docked), local);
});

test("docks a cape, and a repo that is not seeded, read-only and detached", async () => {
	const { ids, origins, ctx, at } = dockHero("cape");
	await dock(ids.docked, undefined, ctx);
	detached(at("docked"));
	await dock(ids.plain, undefined, ctx);
	detached(at("plain"));
	assert.equal(head(at("plain")), head(origins.plain));
});

test("docks a base in a feat's scopes read-only", async () => {
	const { ids, ctx, at } = dockHero("base");
	await dock(ids.feat, undefined, ctx);
	detached(at("docked"));
});

test("moves a detached dock of a base onto its dock branch when docked as a base", async () => {
	const { heroId, ids, origins, ctx, at } = dockHero("base");
	await dock(ids.feat, undefined, ctx);
	detached(at("docked"));
	const tip = commitAll(origins.docked, { "more.md": "more\n" });
	await dock(ids.docked, undefined, ctx);
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], at("docked")), `${heroId}/dock`);
	assert.equal(git(["rev-parse", "--abbrev-ref", "@{upstream}"], at("docked")), "origin/main");
	assert.equal(head(at("docked")), tip);
});

test("refuses to move a detached dock of a base that is dirty, or holds a commit trunk lacks, leaving it as it is", async () => {
	const { ids, ctx, at } = dockHero("base");
	await dock(ids.feat, undefined, ctx);
	const was = head(at("docked"));
	writeFileSync(join(at("docked"), "stray.txt"), "stray\n");
	await assert.rejects(dock(ids.docked, undefined, ctx), /has changed or untracked files, so it was not moved: stray\.txt/);
	detached(at("docked"));
	assert.equal(head(at("docked")), was);
	assert.equal(readFileSync(join(at("docked"), "stray.txt"), "utf8"), "stray\n");
	rmSync(join(at("docked"), "stray.txt"));

	const mine = commitAll(at("docked"), { "mine.md": "mine\n" });
	await assert.rejects(dock(ids.docked, undefined, ctx), /is detached at a commit that origin\/main lacks, so it was not moved onto \S+\/dock/);
	detached(at("docked"));
	assert.equal(head(at("docked")), mine);
});

test("leaves a writable dock of a base as it is, and says why, when it diverges from trunk or a change of its own would be overwritten", async () => {
	const { heroId, ids, origins, ctx, out, at } = dockHero("base");
	await dock(ids.docked, undefined, ctx);
	const mine = commitAll(at("docked"), { "mine.md": "mine\n" });
	commitAll(origins.docked, { "theirs.md": "theirs\n" });
	await dock(ids.docked, undefined, ctx);
	assert.match(out.join("\n"), /cannot be fast-forwarded to origin\/main, so it was left as it is/);
	assert.equal(head(at("docked")), mine);

	git(["reset", "-q", "--hard", "origin/main"], at("docked"));
	writeFileSync(join(at("docked"), "more.md"), "dirty\n");
	commitAll(origins.docked, { "more.md": "again\n" });
	out.length = 0;
	await dock(ids.docked, undefined, ctx);
	assert.match(out.join("\n"), /cannot be fast-forwarded/);
	assert.equal(readFileSync(join(at("docked"), "more.md"), "utf8"), "dirty\n");
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], at("docked")), `${heroId}/dock`);
});

/** A hero with a workspace in its config, and a thread tree: a worktree of its main checkout on a branch of its own. */
function threadTree() {
	const fixture = dockHero();
	commitAll(fixture.hero, { ".nosedive/config.yaml": `${readFileSync(join(fixture.hero, ".nosedive/config.yaml"), "utf8")}workspace: ./workspace\n` });
	const tree = join(tempDir("dock-thread"), "tree");
	git(["worktree", "add", "-qb", "thread/one", tree], fixture.hero);
	return { ...fixture, tree };
}

test("--at workspace docks a repo into a thread tree's workspace, made for it, on the tree's branch", async () => {
	const { tree, ids, origins, at, cache } = threadTree();
	const out = ok(await run(["--at", "workspace", "dock", "plain"], tree));
	const dir = join(tree, "workspace", "plain");
	assert.equal(out, `${dir}: on thread/one at ${git(["rev-parse", "--short", "HEAD"], dir)}`);
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], dir), "thread/one");
	assert.equal(head(dir), head(origins.plain));
	assert.equal(git(["config", "branch.thread/one.nosediveRepo"], dir), ids.plain);
	assert.equal(git(["config", "branch.thread/one.merge"], dir), "refs/heads/thread/one");
	assert.equal(bareGit(["config", "branch.thread/one.nosediveRepo"], cache(ids.plain)), ids.plain, "it is a worktree of the repo's cache");
	assert.equal(readFileSync(join(tree, "workspace", ".gitignore"), "utf8"), "*\n");
	assert.equal(git(["status", "--porcelain"], tree), "", "nothing in the workspace shows in the tree");
	assert.equal(existsSync(at("plain")), false, "no dock is made outside the workspace");

	const again = ok(await run(["--at", "workspace", "dock", "plain"], tree));
	assert.match(again, /, checked out already$/);
	assert.equal(head(dir), head(origins.plain));
});

test("--at workspace docks into a worktree of an official dock, as a thread tree of a docked hero is", async () => {
	const { ids, origins, ctx, at, user } = dockHero();
	const dataId = await registerRepo(origins.docked, "data", origins.plain);
	commitAll(origins.docked, { ".nosedive/config.yaml": `${readFileSync(join(origins.docked, ".nosedive/config.yaml"), "utf8")}workspace: ./workspace\n` });
	await dock(ids.docked, undefined, ctx);
	const tree = join(user, "docks", "thread-owner", "tree");
	mkdirSync(dirname(tree), { recursive: true });
	git(["worktree", "add", "-qb", "thread/two", tree], at("docked"));
	const dev = fileURLToPath(new URL("../scripts/dev.mjs", import.meta.url));
	const result = spawnSync(process.execPath, [dev, "--at", "workspace", "dock", "data"], {
		cwd: tree, env: { ...process.env, NOSEDIVE_HERO: tree }, encoding: "utf8",
	});
	assert.equal(result.status, 0, result.stderr);
	const data = join(tree, "workspace", "data");
	assert.equal(git(["symbolic-ref", "--short", "HEAD"], data), "thread/two");
	assert.equal(head(data), head(origins.plain));
	assert.equal(git(["config", "branch.thread/two.nosediveRepo"], data), dataId);
});

test("--at workspace refuses a tree that is no worktree of a main checkout or official dock, and a detached one", async () => {
	const { ids, origins, ctx, at } = dockHero("cape");
	await registerRepo(origins.docked, "data", origins.plain);
	commitAll(origins.docked, { ".nosedive/config.yaml": `${readFileSync(join(origins.docked, ".nosedive/config.yaml"), "utf8")}workspace: ./workspace\n` });
	await dock(ids.docked, undefined, ctx);
	const stray = join(tempDir("dock-stray"), "tree");
	git(["worktree", "add", "-qb", "thread/stray", stray], at("docked"));
	const refused = await run(["--at", "workspace", "dock", "data"], stray);
	assert.notEqual(refused.code, 0);
	assert.match(refused.err, /cannot dock into .* only the hero's main checkout, an official dock, or a worktree of either can/);
	assert.equal(existsSync(join(stray, "workspace")), false);

	const { tree } = threadTree();
	git(["checkout", "-q", "--detach"], tree);
	const detachedTree = await run(["--at", "workspace", "dock", "plain"], tree);
	assert.notEqual(detachedTree.code, 0);
	assert.match(detachedTree.err, /is detached, so a workspace dock has no branch to be on: put it on a branch, or give --branch <branch>/);
});

test("--at workspace refuses a checkout there on another branch, or no checkout of the repo, checking out none", async () => {
	const { tree, ids } = threadTree();
	ok(await run(["--at", "workspace", "dock", "plain"], tree));
	git(["checkout", "-q", "-b", "elsewhere"], join(tree, "workspace", "plain"));
	const moved = await run(["--at", "workspace", "dock", ids.feat], tree);
	assert.notEqual(moved.code, 0);
	assert.match(moved.err, /workspace[\\/]plain is on elsewhere, not on thread\/one: move it first/);
	assert.equal(existsSync(join(tree, "workspace", "docked")), false, "a refusal checks out none of a feat's repos");

	mkdirSync(join(tree, "workspace", "docked"));
	const occupied = await run(["--at", "workspace", "dock", "docked"], tree);
	assert.match(occupied.err, /workspace[\\/]docked is there already and is no dock of docked: move it first/);
});

test("--at workspace goes only with dock when the workspace is not there yet, and --head not at all", async () => {
	const { tree } = threadTree();
	assert.match((await run(["--at", "workspace", "help"], tree)).err, /and workspace is none/);
	const head = await run(["--at", "workspace", "dock", "plain", "--head", "main"], tree);
	assert.match(head.err, /--head does not go with --at workspace/);
	assert.equal(existsSync(join(tree, "workspace")), false);
});

test("records each dock's provenance in its admin dir as it docks, says where on stderr, and keeps what is there on a second dock", async () => {
	const { ids, ctx, out, at } = dockHero();
	process.env.NOSEDIVE_CREATOR = "claude:tess-ashby";
	try {
		await dock(ids.docked, undefined, ctx);
	} finally {
		delete process.env.NOSEDIVE_CREATOR;
	}
	const hero = readProvenance(at("docked"))!;
	assert.equal(hero.purpose, "writable dock of docked");
	assert.equal(hero.creator, "claude:tess-ashby");
	assert.equal(hero.removeWhen, "never");
	assert.deepEqual(hero.link, [`kb:${ids.docked}`]);
	assert.ok(out.some((line) => line === `dock: provenance ${hero.path}: writable dock of docked`));
	await dock(ids.docked, undefined, ctx);
	assert.equal(readProvenance(at("docked"))!.creator, "claude:tess-ashby");
	assert.equal(readProvenance(at("docked"))!.created, hero.created);
	const { ctx: ctx2, ids: ids2, at: at2 } = dockHero("cape");
	await dock(ids2.feat, undefined, ctx2);
	const plain = readProvenance(at2("plain"))!;
	assert.equal(plain.purpose, "read-only dock of plain");
	assert.equal(plain.creator, "nosedive:dock");
	assert.equal(plain.removeWhen, undefined);
	assert.ok(plain.link!.includes(`kb:${ids2.plain}`) && plain.link!.includes(`kb:${ids2.feat}`) && plain.link!.some((link) => link.startsWith("feat:") && link.endsWith("/some-feat")));
});
