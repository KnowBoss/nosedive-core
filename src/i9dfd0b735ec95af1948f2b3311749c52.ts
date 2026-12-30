import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep, posix } from "node:path";
import { parse } from "yaml";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge, type Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import { i01a13354850c7ba3ba5b8ac41a7b6b11 as listKbDocs } from "./i01a13354850c7ba3ba5b8ac41a7b6b11.ts";
import { i01a13354845c7253a55b60bba87285d8 as findKbDoc } from "./i01a13354845c7253a55b60bba87285d8.ts";
import { i01a138b2b8ee703cab227b010f588b6a as locateKbDoc } from "./i01a138b2b8ee703cab227b010f588b6a.ts";
import { i01a1335482f876d6808aec457f512e80 as readKbDoc } from "./i01a1335482f876d6808aec457f512e80.ts";
import { scopeEntries } from "./i01a18e2a3b4b798d98068d4778a158e6.ts";
import { cacheGit, cachePath, fetchCache, hasRelativeOrigin, origin, remoteKey, userDir } from "./i01a15baf13e27bd88dc880d4871f2210.ts";
import { i01a13c760de87562b4738946402010b8 as checkoutPath, pathComponent } from "./i01a13c760de87562b4738946402010b8.ts";
import { i01a2c21bd9a37334bd25ff79773250fb as writeProvenance, type Provenance } from "./i01a2c21bd9a37334bd25ff79773250fb.ts";

const QUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RepoDoc = ReturnType<typeof listKbDocs>[number];
/** One repo to dock: where, from which cache, and at what. A hero or base dock is on `branch`; any other is detached at `commit`. */
type Plan = { name: string; repoId: string; at: string; cache: string; trunk: string; branch?: string; shown: string; commit: string; note?: string };

/**
 * Checks a repo, or a feat's repos, out under the hero's docks.
 *
 * The `ref` is a quid, a git remote, or a repo doc's name, tried in that order. A hero or base repo is docked on its dock branch, any other read-only. Every dock is checked before any is moved, so a refusal moves none.
 * With `--at workspace`, each repo goes into the hero's workspace instead, on the tree's branch or the one given (dock-into-workspace).
 *
 * @param ref What to dock: a repo or feat quid, a remote, or a repo name.
 * @param head A head to dock every repo read-only at, when given.
 * @param ctx Where it runs, and how it reads and prints.
 * @param branch The branch to put each repo on in the workspace, when given.
 * @returns Nothing; it prints where it docked.
 * @nosedive-feat 01a1336b-c0b8-7cde-b7c6-285196062297
 */
export async function i9dfd0b735ec95af1948f2b3311749c52(ref: string, head: string | undefined, ctx: Ctx, branch?: string): Promise<void> {
	const hero = heroOf(ctx);
	const repos = reposOf(hero);

	const found = find(hero, repos, ref);
	const wanted = found.repo ? [{ doc: found.repo, workBranch: undefined }] : scoped(found.feat!, repos);
	const links = found.feat ? [`feat:${hero.id}/${String(found.feat.fm.name)}`, `kb:${String(found.feat.fm.id)}`] : [];
	if (atWorkspace(hero)) return intoWorkspace(hero, wanted.map(({ doc }) => doc), { head, branch }, ctx, links);
	if (branch !== undefined) throw new Error(`dock --branch puts repos on a branch in the hero's workspace: run it as nosedive --at workspace dock ${ref} --branch ${branch}`);
	const ats = wanted.map(({ doc }) => dockPath(hero, doc));
	if (!mayDock(hero)) {
		let owners: Bridge[] | undefined;
		for (const [i, at] of ats.entries()) {
			const { doc } = wanted[i]!;
			const relativeIdDock = existsSync(at) && at === idDockPath(hero, doc) && hasRelativeOrigin(doc);
			const verified = relativeIdDock ? (owners ??= originBases(hero)).some((owner) => isRepoDock(owner, doc, at)) : isRepoDock(hero, doc, at);
			if (!verified) throw new Error(`cannot dock ${doc.fm.name} from ${hero.dir}: use the hero's main checkout or an official dock`);
		}
		for (const at of ats) {
			ctx.out(at);
			ctx.err(`dock: ${at} was not fast-forwarded from this worktree`);
		}
		return;
	}
	const plans = wanted.map(({ doc, workBranch }, i) => plan(hero, doc, ats[i]!, { head, workBranch, feat: !found.repo }, ctx));
	// Every dock is checked before any is moved, so a refusal moves none.
	const refused = plans.flatMap(refusal);
	if (refused.length > 0) throw new Error(refused.join("\n"));
	for (const each of plans) place(each, ctx, links);
}

/** The hero `ctx` runs in. */
export function heroOf(ctx: Ctx): Bridge {
	const hero = findBridge(ctx.cwd);
	if (!hero?.id) throw new Error("dock runs in a hero");
	return hero;
}

/** The hero's repo docs. */
export function reposOf(hero: Bridge): RepoDoc[] {
	return hero.reposDir && existsSync(hero.reposDir) ? listKbDocs(hero.reposDir) : [];
}

function idDockPath(hero: Bridge, doc: RepoDoc): string {
	const dockerId = String(hero.id);
	const repoId = String(doc.fm.id);
	if (!QUID.test(dockerId) || !QUID.test(repoId)) throw new Error("dock paths require a hero ID and a repo doc ID");
	return join(userDir(), "docks", dockerId.toLowerCase(), repoId.toLowerCase());
}

/** The ID path for new docks, with a compatibility lookup for existing name-based docks. */
export function dockPath(hero: Bridge, doc: RepoDoc): string {
	const at = idDockPath(hero, doc);
	if (existsSync(at)) return at;
	const primary = hero.roots.find((root) => root.id === hero.root);
	const docker = primary && findKbDoc(primary.dir, primary.id)?.fm.name;
	const repo = doc.fm.name;
	if (typeof docker !== "string" || typeof repo !== "string") return at;
	try {
		pathComponent(docker, "the hero's primary root's name");
		pathComponent(repo, "a repo's name");
	} catch {
		return at;
	}
	const legacy = join(userDir(), "docks", docker, repo);
	return isRepoDock(hero, doc, legacy) ? legacy : at;
}

/** Only checkouts that could have placed an ID dock supply a base for its relative origin. */
function originBases(hero: Bridge): Bridge[] {
	const listed = git(hero.dir, "worktree", "list", "--porcelain", "-z");
	const common = git(hero.dir, "rev-parse", "--path-format=absolute", "--git-common-dir");
	if (!listed.ok || !common.ok) return [];
	return listed.text.split("\0\0").flatMap((record, index) => {
		const [path, state] = record.split("\0", 2);
		if (!path?.startsWith("worktree ") || !state?.startsWith("HEAD ")) return [];
		const dir = path.slice(9);
		if (!existsSync(dir)) return [];
		if (index !== 0 && !mayDock({ ...hero, dir }, true)) return [];
		const actual = git(dir, "rev-parse", "--path-format=absolute", "--git-common-dir");
		if (!actual.ok || !same(actual.text, common.text)) return [];
		let owner: Bridge | undefined;
		try {
			owner = readRepoConfig(dir);
		} catch {
			// A broken config in another checkout says nothing about the remaining candidates.
			return [];
		}
		return owner?.id && owner.id.toLowerCase() === hero.id?.toLowerCase() ? [owner] : [];
	});
}

/** A registered checkout of the expected cache, including caches still stored under the old repo ID. */
function isRepoDock(hero: Bridge, doc: RepoDoc, at: string): boolean {
	if (!existsSync(at)) return false;
	const common = git(at, "rev-parse", "--path-format=absolute", "--git-common-dir");
	if (!common.ok) return false;
	const expected = cachePath(origin(hero, doc));
	const legacy = join(userDir(), "cache", `${doc.fm.id}.git`);
	const cachedOrigin = cacheOrigin(common.text);
	return cachedOrigin !== undefined && same(cachePath(cachedOrigin), expected)
		&& (same(common.text, expected) || same(common.text, legacy)) && registeredWorktree(common.text, at);
}

/** Git fetches from the first configured URL when a remote has multiple URLs. */
function cacheOrigin(cache: string): string | undefined {
	const configured = cacheGit(cache, "config", "--null", "--get-all", "remote.origin.url");
	return configured.ok ? configured.stdout.split("\0", 1)[0] : undefined;
}

function registeredWorktree(cache: string, at: string): boolean {
	const listed = cacheGit(cache, "worktree", "list", "--porcelain", "-z");
	return listed.ok && listed.text.split("\0").some((line) => line.startsWith("worktree ") && same(line.slice(9), at));
}

/** A hero can act from its own main checkout or an official writable dock of that hero. */
function mayDock(hero: Bridge, idDockOnly = false): boolean {
	const { dir } = hero;
	const top = git(dir, "rev-parse", "--show-toplevel");
	const gitDir = git(dir, "rev-parse", "--absolute-git-dir");
	const common = git(dir, "rev-parse", "--path-format=absolute", "--git-common-dir");
	if (!top.ok || !same(top.text, dir) || !gitDir.ok || !common.ok) return false;
	if (same(gitDir.text, common.text)) return !idDockOnly;

	const docks = resolve(userDir(), "docks");
	if (!existsSync(docks)) return false;
	const path = relative(realpathSync.native(docks), realpathSync.native(dir));
	const [docker, repo, ...extra] = path.split(sep);
	if (!docker || !repo || docker === ".." || extra.length || isAbsolute(path)) return false;
	const branch = git(dir, "symbolic-ref", "-q", "--short", "HEAD").text;
	const match = /^([0-9a-f-]+)\/dock$/i.exec(branch);
	if (!match || !QUID.test(match[1]!)) return false;
	const repoId = cacheGit(common.text, "config", "--get", `branch.${branch}.nosediveRepo`).text;
	if (QUID.test(docker) && QUID.test(repo)) {
		if (docker.toLowerCase() !== match[1]!.toLowerCase() || repo.toLowerCase() !== repoId.toLowerCase()) return false;
	} else if (idDockOnly || QUID.test(docker) || QUID.test(repo)) {
		return false;
	}
	const remote = cacheOrigin(common.text);
	const cacheHome = resolve(userDir(), "cache");
	const legacyCache = same(dirname(common.text), cacheHome) && QUID.test(posix.basename(common.text.replace(/\\/g, "/"), ".git"));
	return remote !== undefined && (same(common.text, cachePath(remote)) || legacyCache) && registeredWorktree(common.text, dir);
}

/** Whether the target `--at` names is the hero's workspace, which need not exist yet. */
function atWorkspace(hero: Bridge): boolean {
	if (hero.workspace === undefined || !process.env.NOSEDIVE_AT) return false;
	if (existsSync(hero.targetDir) && existsSync(hero.workspace)) return same(hero.targetDir, hero.workspace);
	const spelled = (path: string) => {
		const text = resolve(path).replace(/\\/g, "/");
		return process.platform === "win32" ? text.toLowerCase() : text;
	};
	return spelled(hero.targetDir) === spelled(hero.workspace);
}

/** One repo to check out in the workspace: where, from which cache, and on which branch. */
type Placement = { name: string; repoId: string; at: string; cache: string; trunk: string; branch: string };

/**
 * Checks each repo out at `<workspace>/<name>` on one branch, so a hero's tree holds its spec and its code together (dock-into-workspace).
 * Only the hero's main checkout, an official dock of it, or a worktree of either may: a thread tree is such a worktree. Every checkout is
 * checked before any is made, and one already there on the branch is left as it is.
 */
function intoWorkspace(hero: Bridge, docs: RepoDoc[], { head, branch }: { head?: string; branch?: string }, ctx: Ctx, links: string[] = []): void {
	const workspace = hero.workspace!;
	if (head !== undefined) throw new Error(`a workspace dock is on a branch, so --head does not go with --at workspace: dock without --at to read a head`);
	// A worktree's relative origins are read from the checkout it is a worktree of, so its repos share that checkout's caches.
	const owner = mayDock(hero) ? hero : originBases(hero)[0];
	if (!owner) throw new Error(`cannot dock into ${workspace} from ${hero.dir}: only the hero's main checkout, an official dock, or a worktree of either can`);
	const on = branch ?? git(hero.dir, "symbolic-ref", "-q", "--short", "HEAD").text;
	if (!on) throw new Error(`${hero.dir} is detached, so a workspace dock has no branch to be on: put it on a branch, or give --branch <branch>`);
	must(git(hero.dir, "check-ref-format", "--branch", on), `${on} is no branch name`);
	const placements = docs.map((doc): Placement => {
		const name = String(doc.fm.name);
		const at = checkoutPath(hero, name);
		const { cache, trunk } = fetchCache(owner, doc, ctx);
		return { name, repoId: String(doc.fm.id).toLowerCase(), at, cache, trunk, branch: on };
	});
	// Every checkout is checked before any is made, so a refusal makes none.
	const refused = placements.flatMap(workspaceRefusal);
	if (refused.length > 0) throw new Error(refused.join("\n"));
	// As seed makes it: the workspace ignores everything in it, itself included, so nothing checked out there is committed to the tree.
	mkdirSync(workspace, { recursive: true });
	if (!existsSync(join(workspace, ".gitignore"))) writeFileSync(join(workspace, ".gitignore"), "*\n");
	for (const each of placements) {
		placeInWorkspace(each, ctx);
		record(each.at, { purpose: `workspace checkout of ${each.name} on ${each.branch} for hero ${hero.id}`, link: [`kb:${each.repoId}`, ...links] }, ctx);
	}
}

/** Why a repo cannot be checked out in the workspace on its branch, if it cannot. */
function workspaceRefusal({ name, repoId, at, cache, branch }: Placement): string[] {
	const registered = cacheGit(cache, "config", "--get", `branch.${branch}.nosediveRepo`);
	if (registered.ok && registered.text.toLowerCase() !== repoId) return [`${branch} is already assigned to repo ${registered.text}: cannot dock ${name} on it`];
	if (existsSync(at)) {
		const common = git(at, "rev-parse", "--path-format=absolute", "--git-common-dir");
		if (!common.ok || !same(common.text, cache) || !registeredWorktree(cache, at)) return [`${at} is there already and is no dock of ${name}: move it first`];
		const on = git(at, "symbolic-ref", "-q", "HEAD");
		if (!on.ok) return [`${at} is detached, not on ${branch}: move it first`];
		return on.text === `refs/heads/${branch}` ? [] : [`${at} is on ${on.text.replace(/^refs\/heads\//, "")}, not on ${branch}: move it first`];
	}
	cacheGit(cache, "worktree", "prune");
	const listed = cacheGit(cache, "worktree", "list", "--porcelain", "-z");
	const holder = listed.ok ? listed.text.split("\0\0").find((record) => record.split("\0").includes(`branch refs/heads/${branch}`)) : undefined;
	return holder ? [`${name}'s ${branch} is checked out at ${holder.split("\0", 1)[0]!.slice(9)} already: cannot check it out at ${at} too`] : [];
}

function placeInWorkspace({ name, repoId, at, cache, trunk, branch }: Placement, ctx: Ctx): void {
	if (existsSync(at)) {
		ctx.out(`${at}: on ${branch} at ${short(at)}, checked out already`);
		return;
	}
	if (!cacheGit(cache, "rev-parse", "--verify", "-q", `refs/heads/${branch}`).ok) {
		// The branch starts where origin has it, else at trunk, as hydrate starts a feat's.
		const start = [`refs/remotes/origin/${branch}`, `refs/remotes/origin/${trunk}`].find((ref) => cacheGit(cache, "rev-parse", "--verify", "-q", ref).ok)!;
		must(cacheGit(cache, "branch", "-q", "--no-track", branch, start), `cannot make ${branch} in ${name}'s cache`);
	}
	add(cache, at, name, [at, branch]);
	// It tracks the branch of its name on origin, and says whose repo it is, as a dock branch does.
	for (const [key, value] of Object.entries({ [`branch.${branch}.remote`]: "origin", [`branch.${branch}.merge`]: `refs/heads/${branch}`, [`branch.${branch}.nosediveRepo`]: repoId })) {
		must(cacheGit(cache, "config", "--replace-all", key, value), `cannot configure ${key}`);
	}
	ctx.out(`${at}: on ${branch} at ${short(at)}`);
}

/** Docks a repo read-only at `commit` as dock does, but reports to stderr, for a caller whose stdout is something else. */
export function dockAt(hero: Bridge, doc: RepoDoc, commit: string, ctx: Ctx): void {
	if (!mayDock(hero)) throw new Error(`cannot dock ${doc.fm.name} from ${hero.dir}: use the hero's main checkout or an official dock`);
	const one = plan(hero, doc, dockPath(hero, doc), { head: commit, feat: false }, ctx);
	const refused = refusal(one);
	if (refused.length > 0) throw new Error(refused.join("\n"));
	place(one, { ...ctx, out: ctx.err });
}

/** A quid's repo doc, else its doc as a feat; then the repo doc a remote or a name finds. */
function find(hero: Bridge, repos: RepoDoc[], ref: string): { repo?: RepoDoc; feat?: ReturnType<typeof locateKbDoc> } {
	if (QUID.test(ref)) {
		const id = ref.toLowerCase();
		const repo = repos.find((doc) => doc.fm.id === id);
		if (repo) return { repo };
		const feat = locateKbDoc(hero, id);
		if (feat) return { feat };
	}
	const key = remoteKey(ref);
	const origin = (doc: RepoDoc) => (doc.fm.meta as { remotes?: { origin?: unknown } } | undefined)?.remotes?.origin;
	for (const found of [repos.filter((doc) => typeof origin(doc) === "string" && remoteKey(origin(doc) as string) === key), repos.filter((doc) => doc.fm.name === ref)]) {
		if (found.length > 1) throw new Error(`${ref} names ${found.length} repo docs, ${found.map((doc) => String(doc.fm.name)).join(" and ")}: dock one by its quid`);
		if (found.length === 1) return { repo: found[0] };
	}
	throw new Error(`no repo doc or doc of the hero's is ${ref}`);
}

/**
 * A feat's repos, by its scope entries keyed by repo doc quid. An entry for a kind's owner, keyed by a seeded id and carrying
 * `canonical`, `version`, `schema` or `meta` (kind-model), names no repo, so it is passed over.
 */
function scoped(feat: NonNullable<ReturnType<typeof locateKbDoc>>, repos: RepoDoc[]): { doc: RepoDoc; workBranch: string | undefined }[] {
	const label = `${String(feat.fm.kind)} ${String(feat.fm.name)}`;
	const wanted = [...scopeEntries(feat.fm.scopes)].flatMap(([key, entry]) => {
		const doc = repos.find((repo) => repo.fm.id === key.toLowerCase());
		if (doc) return [{ doc, workBranch: typeof entry["work-branch"] === "string" ? entry["work-branch"] : undefined }];
		if (["canonical", "version", "schema", "meta"].some((field) => field in entry)) return [];
		throw new Error(`${label} scopes ${key}, which is no repo doc of the hero's`);
	});
	if (wanted.length === 0) throw new Error(`${label} has no scopes naming a repo, so there is nothing to dock`);
	return wanted;
}

function plan(hero: Bridge, doc: RepoDoc, at: string, { head, workBranch, feat }: { head?: string; workBranch?: string; feat: boolean }, ctx: Ctx): Plan {
	const name = String(doc.fm.name);
	const { cache, trunk } = fetchCache(hero, doc, ctx);
	const commit = (rev: string) => cacheGit(cache, "rev-parse", "--verify", "-q", `${rev}^{commit}`);
	const base = { name, repoId: String(doc.fm.id).toLowerCase(), at, cache, trunk };
	if (head !== undefined) {
		const branch = commit(`refs/remotes/origin/${head}`);
		const rev = branch.ok ? branch : commit(head);
		if (!rev.ok) throw new Error(`${name} has no ${head} to dock`);
		return { ...base, shown: branch.ok ? `origin/${head}` : head, commit: rev.text };
	}
	let note: string | undefined;
	if (workBranch !== undefined) {
		const branch = commit(`refs/remotes/origin/${workBranch}`);
		if (branch.ok) return { ...base, shown: `origin/${workBranch}`, commit: branch.text };
		note = `dock: ${name}'s remote has no branch ${workBranch}, so it is docked at ${trunk}`;
	}
	const tip = `refs/remotes/origin/${trunk}`;
	const docked = { ...base, shown: `origin/${trunk}`, commit: commit(tip).text, note };
	// A hero or base in a feat's scopes is docked read-only, as the feat's work is read there (dock-read-only-detached).
	if (feat || !holdsHeroOrBase(cache, tip)) return docked;
	const branch = dockBranch(cache, at, hero.id!, at === idDockPath(hero, doc));
	return { ...docked, branch };
}

function dockBranch(cache: string, at: string, id: string, idDock: boolean): string {
	const wanted = `${id}/dock`;
	// The path uses lowercase IDs, but a registered worktree's Git refs keep their original spelling.
	if (existsSync(at) && registeredWorktree(cache, at)) {
		const on = git(at, "symbolic-ref", "-q", "HEAD");
		const match = on.ok && /^refs\/heads\/([^/]+)\/dock$/.exec(on.text);
		if (match && match[1]!.toLowerCase() === id.toLowerCase()) return `${match[1]}/dock`;
	}
	if (!idDock) return wanted;
	// Removing a worktree leaves its branch behind. Prefer that local work over a published tip.
	for (const prefix of ["refs/heads/", "refs/remotes/origin/nosedive/"]) {
		const listed = cacheGit(cache, "for-each-ref", "--ignore-case", "--format=%(refname)", prefix + wanted);
		must(listed, `cannot look up ${prefix}${wanted}`);
		const matches = listed.text.split(/\r?\n/)
			.filter((ref) => ref.startsWith(prefix) && ref.endsWith("/dock"))
			.map((ref) => ref.slice(prefix.length))
			.filter((branch) => branch.toLowerCase() === wanted.toLowerCase());
		if (matches.includes(wanted)) return wanted;
		if (matches.length > 1) throw new Error(`ambiguous dock refs under ${prefix}: ${matches.join(", ")}`);
		if (matches.length) return matches[0]!;
	}
	return wanted;
}

/** Whether a commit's config names a primary root of kind hero or base: the root whose quid is its `id`, else its first. @see kb/01a1bd83-70eb-761d-998c-c4d957a14cfd.md */
function holdsHeroOrBase(cache: string, tip: string): boolean {
	const config = cacheGit(cache, "show", `${tip}:.nosedive/config.yaml`);
	if (!config.ok) return false;
	let parsed: { id?: unknown; roots?: unknown };
	try {
		parsed = (parse(config.text) ?? {}) as typeof parsed;
	} catch {
		return false;
	}
	const roots = (Array.isArray(parsed.roots) ? parsed.roots : []).filter((path): path is string => typeof path === "string");
	const primary = roots.find((path) => typeof parsed.id === "string" && path.toLowerCase().endsWith(`${parsed.id.toLowerCase()}.md`)) ?? roots[0];
	if (!primary) return false;
	const root = cacheGit(cache, "show", `${tip}:${posix.normalize(primary)}`);
	if (!root.ok) return false;
	try {
		const kind = readKbDoc(root.text, primary).fm.kind;
		return typeof kind === "string" && /^(?:.*:)?(?:hero|base)$/.test(kind);
	} catch {
		return false;
	}
}

/** Why the dock at a plan's path cannot be moved there, if it cannot. */
function refusal({ name, repoId, at, cache, branch, shown, commit }: Plan): string[] {
	if (branch) {
		const registered = cacheGit(cache, "config", "--get", `branch.${branch}.nosediveRepo`);
		if (registered.ok && registered.text.toLowerCase() !== repoId) return [`${branch} is already assigned to repo ${registered.text}: cannot dock ${name} on it`];
	}
	if (!existsSync(at)) return [];
	const common = git(at, "rev-parse", "--path-format=absolute", "--git-common-dir");
	if (!common.ok || !same(common.text, cache)) return [`${at} is there already and is no dock of ${name}: move it first`];
	const on = git(at, "symbolic-ref", "-q", "HEAD");
	const current = on.text.replace(/^refs\/heads\//, "");
	if (branch && on.ok) return on.text === `refs/heads/${branch}` ? [] : [`${at} is on ${current}, not on ${branch} as a writable dock is: move it first`];
	if (on.ok) return [`${at} is on ${current}, not detached as a read-only dock is: move it first`];
	const files = [...git(at, "diff", "--name-only", "HEAD").text.split("\n"), ...git(at, "ls-files", "--others", "--exclude-standard").text.split("\n")].filter(Boolean);
	if (files.length > 0) return [`${at} has changed or untracked files, so it was not moved: ${[...new Set(files)].join(", ")}`];
	// A detached dock becomes writable only if its HEAD is on trunk's history, so no commit is left behind on the move.
	return branch && !git(at, "merge-base", "--is-ancestor", "HEAD", commit).ok ? [`${at} is detached at a commit that ${shown} lacks, so it was not moved onto ${branch}`] : [];
}

function place({ name, repoId, at, cache, trunk, branch, shown, commit, note }: Plan, ctx: Ctx, links: string[] = []): void {
	if (note) ctx.err(note);
	const there = existsSync(at);
	if (branch) {
		const tip = `refs/remotes/origin/${trunk}`;
		const published = `refs/remotes/origin/nosedive/${branch}`;
		let checkoutWarning: string | undefined;
		if (!cacheGit(cache, "show-ref", "--verify", "--quiet", `refs/heads/${branch}`).ok) {
			const start = cacheGit(cache, "show-ref", "--verify", "--quiet", published).ok ? published : tip;
			// A failed worktree add must not reserve this branch at one repo doc's starting tip.
			if (!there) add(cache, at, name, ["--detach", at, start]);
			const checkout = git(at, "checkout", "-q", "--no-track", "-b", branch, there ? start : "HEAD");
			if (!checkout.ok) {
				// A post-checkout hook can fail after Git has already attached the new branch.
				const on = git(at, "symbolic-ref", "-q", "HEAD");
				if (!on.ok || on.text !== `refs/heads/${branch}`) must(checkout, `cannot move ${at} onto ${branch}`);
				checkoutWarning = `dock: warning: checkout attached ${at} to ${branch} but reported an error: ${checkout.text}`;
			}
		} else if (there) {
			// A detached dock, left read-only from before it could be writable, goes onto the branch first; refusal has checked that loses nothing.
			if (!git(at, "symbolic-ref", "-q", "HEAD").ok) {
				must(git(at, "checkout", "-q", branch), `cannot move ${at} onto ${branch}`);
			}
		} else {
			add(cache, at, name, [at, branch]);
		}
		configureDockBranch(cache, branch, repoId, trunk);
		const ff = git(at, "merge", "-q", "--ff-only", tip);
		if (!ff.ok) ctx.err(`dock: ${at} cannot be fast-forwarded to origin/${trunk}, so it was left as it is: ${ff.text}`);
		if (checkoutWarning) ctx.err(checkoutWarning);
		ctx.out(`${at}: on ${branch} at ${short(at)}\nnosedive seed there builds its capes`);
		record(at, { purpose: `writable dock of ${name}`, link: [`kb:${repoId}`, ...links], removeWhen: "never" }, ctx);
		return;
	}
	if (there) must(git(at, "checkout", "-q", "--detach", commit), `cannot move ${at} to ${shown}`);
	else add(cache, at, name, ["--detach", at, commit]);
	ctx.out(`${at}: detached at ${shown} ${short(at)}`);
	record(at, { purpose: `read-only dock of ${name}`, link: [`kb:${repoId}`, ...links] }, ctx);
}

/**
 * Records why a dock is there, in the same step that places it, and says where and why on stderr, since stdout is the dock report.
 * Keys a person or an earlier dock set are kept. A failed write is reported and docking goes on: a worktree with no provenance needs a look.
 * @see kb/01a2c21b-d9a3-7334-bd25-ff79773250fb.md
 */
function record(at: string, fields: Omit<Provenance, "creator" | "session">, ctx: Ctx): void {
	const { NOSEDIVE_CREATOR: creator, NOSEDIVE_SESSION: session } = process.env;
	try {
		const { path } = writeProvenance(at, { ...fields, creator: creator || "nosedive:dock", ...(session ? { session } : {}) });
		ctx.err(`dock: provenance ${path}: ${fields.purpose}`);
	} catch (error) {
		ctx.err(`dock: warning: no provenance recorded for ${at}: ${(error as Error).message}`);
	}
}

/** Only the dock branch selects this push remote. The upstream still points at trunk. */
function configureDockBranch(cache: string, branch: string, repoId: string, trunk: string): void {
	const pushRemote = `nosedive-dock-${branch.split("/")[0]}`;
	const destination = `refs/heads/nosedive/${branch}`;
	// Copy config, not resolved endpoints: Git must apply its rewrite rules exactly once.
	for (const field of ["url", "pushurl"]) {
		const source = `remote.origin.${field}`;
		const target = `remote.${pushRemote}.${field}`;
		const values = cacheGit(cache, "config", "--null", "--get-all", source);
		if (field !== "pushurl" || values.status !== 1) must(values, `cannot read ${source}`);
		const cleared = cacheGit(cache, "config", "--unset-all", target);
		if (cleared.status !== 5) must(cleared, `cannot clear ${target}`); // 5: no such key
		if (values.ok) {
			for (const value of values.stdout.split("\0").slice(0, -1)) {
				must(cacheGit(cache, "config", "--add", target, value), `cannot configure ${target}`);
			}
		}
	}
	const config = {
		[`remote.${pushRemote}.fetch`]: `+${destination}:refs/remotes/origin/nosedive/${branch}`,
		[`remote.${pushRemote}.push`]: `refs/heads/${branch}:${destination}`,
		[`remote.${pushRemote}.skipFetchAll`]: "true",
		[`branch.${branch}.remote`]: "origin",
		[`branch.${branch}.merge`]: `refs/heads/${trunk}`,
		[`branch.${branch}.nosediveRepo`]: repoId,
		[`branch.${branch}.pushRemote`]: pushRemote,
	};
	for (const [key, value] of Object.entries(config)) {
		must(cacheGit(cache, "config", "--replace-all", key, value), `cannot configure ${key}`);
	}
}

/** A worktree of the cache, outside the hero, so a session at the dock reads none of its CLAUDE.md (dock-by-docker). */
function add(cache: string, at: string, name: string, args: string[]): void {
	cacheGit(cache, "worktree", "prune");
	mkdirSync(dirname(at), { recursive: true });
	must(cacheGit(cache, "worktree", "add", "-q", ...args), `cannot check ${name} out at ${at}`);
	// As hydrate does: with per-worktree config on, the cache's core.bare reaches the worktree unless it says otherwise.
	if (cacheGit(cache, "config", "--bool", "extensions.worktreeConfig").text === "true") git(at, "config", "--worktree", "core.bare", "false");
}

function short(at: string): string {
	return git(at, "rev-parse", "--short", "HEAD").text;
}

function same(a: string, b: string): boolean {
	const real = (path: string) => {
		const text = realpathSync.native(path).replace(/\\/g, "/");
		return process.platform === "win32" ? text.toLowerCase() : text;
	};
	return existsSync(a) && existsSync(b) && real(a) === real(b);
}

function must(result: { ok: boolean; text: string }, what: string): void {
	if (!result.ok) throw new Error(`${what}: ${result.text}`);
}

function git(cwd: string, ...args: string[]): { ok: boolean; text: string } {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	return { ok: result.status === 0, text: (result.status === 0 ? result.stdout : result.stderr || result.stdout || "").trim() };
}
