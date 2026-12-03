import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a1335480c776ba8945020d0af333eb as mintUuid } from "./i01a1335480c776ba8945020d0af333eb.ts";
import { cacheGit, fetchCache, remoteKey, userDir } from "./i01a15baf13e27bd88dc880d4871f2210.ts";

const QUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** A credential verifier: the sha256 of a token, in hex. Never the token itself. */
const VERIFIER = /^[0-9a-f]{64}$/;
const MOUNT = /^[a-z][a-z0-9-]{0,63}$/;
/** A git config key: `section.name` or `section.subsection.name`, with no newline. */
const CONFIG_KEY = /^[A-Za-z][A-Za-z0-9-]*(\.[^\n\r\0]+)?\.[A-Za-z][A-Za-z0-9-]*$/;
/** The keys this lib owns; a request's `config` may set any other. */
const OWN = ["id", "repo", "base", "owner", "parent", "feat", "mount"] as const;
const MAX_CONFIG = 64;

type RepoDoc = { fm: Record<string, unknown> };
type Say = { out(text: string): void; err(text: string): void };

export type WorktreeRequest = {
	/** The repo: a repo doc of `hero`'s, or its origin, a remote or an absolute path, so a repo no hero registers works too. */
	repo: RepoDoc | string;
	/** The branch to start from, on origin; the repo's trunk when not given. */
	base?: string;
	/** The verifier (sha256 hex) of the token that owns it; never the token. */
	owner?: string;
	/** The worktree it was asked for under, so the two sync and release together. */
	parent?: string;
	/** The feat it is for. */
	feat?: string;
	/** The name it is mounted under where it was asked for, such as `data`. */
	mount?: string;
	/** Any other git config the worktree should have, its own and no one else's. */
	config?: Record<string, string>;
};

/** A worktree as the registry holds it: its own git config, read back. */
export type Worktree = {
	id: string;
	dir: string;
	/** Its origin's remote key. */
	repo: string;
	branch: string;
	/** The branch on origin it started from, and syncs to. */
	base: string;
	owner?: string;
	parent?: string;
	feat?: string;
	mount?: string;
	/** When it was made, read from its id. */
	created: number;
	/** Every other key in its own config. */
	config: Record<string, string>;
};

/**
 * Makes a worktree of any repo, at `~/.nosedive/worktrees/<quid>`, on a branch of its own, and records who asked for it in its own git config.
 *
 * @param hero The hero whose repo doc it is, or that a relative origin is resolved against; none for a remote alone.
 * @param request The repo, where to start, and what to record.
 * @param ctx Where to say what was fetched.
 * @returns The worktree, as `listWorktrees` reads it.
 */
export function i01a23c39988d7fd595475432a1995288(hero: Bridge | undefined, request: WorktreeRequest, ctx: Say): Worktree {
	const { owner, parent, feat, mount } = request;
	if (owner !== undefined && !VERIFIER.test(owner)) throw new Error("a worktree's owner is a token's verifier, 64 hex digits, never the token");
	if (feat !== undefined && !QUID.test(feat)) throw new Error(`a worktree's feat is a quid, not ${feat}`);
	if (mount !== undefined && !MOUNT.test(mount)) throw new Error(`a mount is named in lower case letters, digits and -, not ${mount}`);
	if (parent !== undefined && !readWorktree(parent)) throw new Error(`no worktree ${parent} to ask under`);
	const config = Object.entries(request.config ?? {});
	if (config.length > MAX_CONFIG) throw new Error(`a worktree takes at most ${MAX_CONFIG} config keys`);
	for (const [key, value] of config) {
		if (!CONFIG_KEY.test(key)) throw new Error(`${key} is no git config key`);
		if (/^nosedive\.[^.]+$/i.test(key) && (OWN as readonly string[]).includes(key.split(".")[1]!.toLowerCase())) throw new Error(`${key} is the worktree's own to set`);
		if (/^(core|extensions|include|includeif)\./i.test(key)) throw new Error(`${key} would change how git reads the repo, so a worktree cannot set it`);
		if (typeof value !== "string" || /[\n\r\0]/.test(value)) throw new Error(`${key} takes one line of text`);
	}

	const doc: RepoDoc = typeof request.repo === "string" ? { fm: { name: nameOf(request.repo), meta: { remotes: { origin: request.repo } } } } : request.repo;
	if (typeof request.repo === "string" && !hero && !/^[a-z][a-z0-9+.-]*:\/\/|^git@/i.test(request.repo) && !/^([A-Za-z]:)?[\\/]/.test(request.repo)) {
		throw new Error(`${request.repo} is relative, so it needs a hero to resolve it against`);
	}
	const { cache, trunk } = fetchCache(hero ?? ({ dir: process.cwd() } as Bridge), doc, ctx);
	const base = request.base ?? trunk;
	const start = `refs/remotes/origin/${base}`;
	if (!cacheGit(cache, "check-ref-format", "--branch", base).ok || !cacheGit(cache, "rev-parse", "--verify", "-q", start).ok) {
		throw new Error(`${String(doc.fm.name)} has no branch ${base} on origin to start from`);
	}
	worktreeConfigOn(cache);

	const id = mintUuid();
	const dir = worktreeDir(id);
	const branch = `wt/${id}`;
	mkdirSync(join(userDir(), "worktrees"), { recursive: true });
	const added = cacheGit(cache, "worktree", "add", "-q", "--no-track", "-b", branch, dir, start);
	if (!added.ok) throw new Error(`cannot make a worktree of ${String(doc.fm.name)}: ${added.text}`);
	// It tracks the branch it started from, so a plain push or pull in it knows where to go.
	cacheGit(cache, "config", `branch.${branch}.remote`, "origin");
	cacheGit(cache, "config", `branch.${branch}.merge`, `refs/heads/${base}`);
	const own: [string, string | undefined][] = [
		["core.bare", "false"],
		["nosedive.id", id],
		["nosedive.repo", cacheGit(cache, "config", "nosedive.key").text || remoteKey(cache)],
		["nosedive.base", base],
		["nosedive.owner", owner],
		["nosedive.parent", parent],
		["nosedive.feat", feat],
		["nosedive.mount", mount],
	];
	for (const [key, value] of [...own, ...config]) {
		if (value === undefined) continue;
		const set = git(dir, "config", "--worktree", key, value);
		if (!set.ok) {
			cacheGit(cache, "worktree", "remove", "--force", dir);
			cacheGit(cache, "branch", "-D", branch);
			throw new Error(`cannot set ${key} on the worktree: ${set.text}`);
		}
	}
	return readWorktree(id)!;
}

/** Where a worktree is: `~/.nosedive/worktrees/<id>`. */
export function worktreeDir(id: string): string {
	if (!QUID.test(id)) throw new Error(`${id} is no worktree id`);
	return join(userDir(), "worktrees", id);
}

/** One worktree, read from its own config; none when it is not there or nosedive did not make it. */
export function readWorktree(id: string): Worktree | undefined {
	if (!QUID.test(id)) return undefined;
	const dir = worktreeDir(id);
	try {
		if (!lstatSync(dir).isDirectory() || !existsSync(join(dir, ".git"))) return undefined;
	} catch {
		return undefined;
	}
	const listed = git(dir, "config", "--worktree", "--null", "--list");
	if (!listed.ok) return undefined;
	const config: Record<string, string> = {};
	for (const entry of listed.raw.split("\0").filter(Boolean)) {
		const at = entry.indexOf("\n");
		config[at < 0 ? entry : entry.slice(0, at)] = at < 0 ? "true" : entry.slice(at + 1);
	}
	if (config["nosedive.id"] !== id) return undefined;
	const take = (key: string) => {
		const value = config[`nosedive.${key}`];
		delete config[`nosedive.${key}`];
		return value;
	};
	delete config["core.bare"];
	take("id");
	const repo = take("repo") ?? "", base = take("base") ?? "";
	const optional = Object.fromEntries((["owner", "parent", "feat", "mount"] as const).flatMap((key) => {
		const value = take(key);
		return value === undefined ? [] : [[key, value]];
	}));
	return { id, dir, repo, branch: `wt/${id}`, base, ...optional, created: createdAt(id), config };
}

/** Every worktree nosedive made, oldest first, narrowed to those matching each filter given. */
export function listWorktrees(filter: { owner?: string; parent?: string; feat?: string; mount?: string; repo?: string } = {}): Worktree[] {
	const root = join(userDir(), "worktrees");
	if (!existsSync(root)) return [];
	return readdirSync(root).filter((name) => QUID.test(name)).sort().flatMap((id) => {
		const each = readWorktree(id);
		if (!each) return [];
		const matches = Object.entries(filter).every(([key, value]) => value === undefined || each[key as keyof typeof filter] === value);
		return matches ? [each] : [];
	});
}

/** Why a worktree cannot be released without losing work: its uncommitted changes, or commits origin does not have; none when it can. */
export function worktreeHolds(id: string): string | undefined {
	const dir = worktreeDir(id);
	const status = git(dir, "status", "--porcelain");
	if (!status.ok) return `cannot read ${id}: ${status.text}`;
	if (status.text) return `${id} has changes it would lose`;
	const ahead = git(dir, "log", "--oneline", "HEAD", "--not", "--remotes=origin");
	if (ahead.text) return `${id} has commits origin does not have`;
	return undefined;
}

/**
 * Removes a worktree and its branch, refusing while it holds work origin lacks unless `force`, and refusing while worktrees asked for under it remain.
 */
export function releaseWorktree(id: string, options: { force?: boolean } = {}): void {
	const found = readWorktree(id);
	if (!found) throw new Error(`no worktree ${id}`);
	const children = listWorktrees({ parent: id });
	if (children.length) throw new Error(`${id} has worktrees asked for under it, release them first: ${children.map((each) => each.id).join(", ")}`);
	const holds = worktreeHolds(id);
	if (holds && !options.force) throw new Error(`${holds}, so it stays`);
	const cache = git(found.dir, "rev-parse", "--path-format=absolute", "--git-common-dir").text;
	const removed = cacheGit(cache, "worktree", "remove", "--force", found.dir);
	if (!removed.ok) throw new Error(`cannot remove ${id}: ${removed.text}`);
	cacheGit(cache, "branch", "-q", "-D", found.branch);
	cacheGit(cache, "config", "--remove-section", `branch.${found.branch}`);
}

/** Releases every worktree made before `before` that holds nothing origin lacks and has no worktrees under it; returns what it released and what it kept, with why. */
export function pruneWorktrees(before: number): { released: string[]; kept: { id: string; why: string }[] } {
	const released: string[] = [], kept: { id: string; why: string }[] = [];
	// Newest first, so a child goes before the parent it was asked for under.
	for (const each of listWorktrees().filter((each) => each.created < before).reverse()) {
		try {
			releaseWorktree(each.id);
			released.push(each.id);
		} catch (error) {
			kept.push({ id: each.id, why: error instanceof Error ? error.message : String(error) });
		}
	}
	return { released, kept };
}

/** When a uuid v7 was minted, in epoch milliseconds. */
function createdAt(id: string): number {
	return Number.parseInt(id.replace(/-/g, "").slice(0, 12), 16);
}

function nameOf(remote: string): string {
	return remote.replace(/\\/g, "/").replace(/\/+$/, "").replace(/\.git$/i, "").split(/[/:]/).pop() || "repo";
}

/**
 * Turns per-worktree config on in a cache, so each worktree keeps config of its own. The cache's `core.bare` moves to its own worktree config, as git asks,
 * so the checkouts it already serves stay checkouts.
 */
function worktreeConfigOn(cache: string): void {
	if (cacheGit(cache, "config", "--bool", "extensions.worktreeConfig").text === "true") return;
	cacheGit(cache, "config", "extensions.worktreeConfig", "true");
	cacheGit(cache, "config", "--worktree", "core.bare", "true");
	cacheGit(cache, "config", "--unset", "core.bare");
}

function git(cwd: string, ...args: string[]): { ok: boolean; text: string; raw: string } {
	const result = spawnSync("git", args, { cwd, encoding: "utf8" });
	return { ok: result.status === 0, text: (result.status === 0 ? result.stdout : result.stderr || result.stdout || "").trim(), raw: result.stdout ?? "" };
}
