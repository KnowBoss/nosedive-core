import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { parseDocument } from "yaml";
import type { Cape, Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13354850c7ba3ba5b8ac41a7b6b11 as listKbDocs } from "./i01a13354850c7ba3ba5b8ac41a7b6b11.ts";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a141f869bf7f76b5bc81aa991ff9b9 as configuredCapes } from "./i01a141f869bf7f76b5bc81aa991ff9b9.ts";
import { userDir as nosediveUserDir } from "./i01a15baf13e27bd88dc880d4871f2210.ts";

export type StoreMode = "live" | "demo";
export type SaveOutcome =
	| { kind: "pushed"; code: 0; line: string; pushed: number }
	| { kind: "nothing"; code: 10; line: string }
	| { kind: "held"; code: 11; line: string; unpushed: number; reason: string }
	| { kind: "conflict"; code: 12; line: string; files: string[] };
export type CapeStore = { dir: string; mode: StoreMode; repo: string; folder: string; forced: boolean; unpushed: number; save(message: string): Promise<SaveOutcome> };
export type StoreBinding = { repo: string; folder: string };

const locks = new Map<string, Promise<void>>();
function userDir(): string {
	return resolve(nosediveUserDir());
}

/** Where a store's demo data lives: its bare remote and checkout sit under here. */
export function demoStoreRoot(bridge: Bridge, cape: string, name: string): string {
	return join(userDir(), "demo", bridge.id!, cape, name);
}

/** Where a bound store's repo is checked out for this hero. */
export function storeDock(bridge: Bridge, docId: string): string {
	return join(userDir(), "docks", bridge.id!, docId);
}

function hero(ctx?: Pick<Ctx, "cwd">): Bridge {
	const bridge = findBridge(process.env.NOSEDIVE_HERO || ctx?.cwd || process.cwd());
	if (!bridge?.id) throw new Error("stores need a seeded hero with an id");
	return bridge;
}

export function capeName(cape: Pick<Cape, "name" | "shortName">): string {
	return cape.shortName ?? cape.name;
}

export function declaredCapes(ctx: Ctx): Cape[] {
	const bridge = hero(ctx);
	const core = ctx.capes[0]!;
	const worn = configuredCapes(bridge, core).flatMap((configured) => configured.build?.stores?.length ? [{
		id: configured.build.id, owner: configured.build.owner, name: configured.name, shortName: configured.build.shortName,
		commit: configured.build.commit, version: configured.build.version, minimumCore: configured.build.minimumCore,
		stores: configured.build.stores, docs: {}, index: {}, kinds: {},
	} as Cape] : []);
	return [...ctx.capes.filter((cape, at) => at > 0 && cape.stores?.length), ...worn.filter((cape) => !ctx.capes.some((loaded) => loaded.id === cape.id))];
}

export function declaredStore(ctx: Ctx, key: string): { cape: Cape; name: string } {
	const found = declaredCapes(ctx).flatMap((cape) => (cape.stores ?? []).map((declaration) => ({ cape, name: declaration.name, key: storeKey(cape, declaration.name) }))).find((candidate) => candidate.key === key);
	if (!found) throw new Error(`no worn cape declares store ${key}`);
	return found;
}

export function storeKey(cape: Pick<Cape, "name" | "shortName">, name: string): string {
	return `${capeName(cape)}/${name}`;
}

export function storeBindings(bridge: Bridge): Record<string, StoreBinding> {
	const raw = bridge.config.stores;
	if (raw === undefined) return {};
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${bridge.configPath}: stores must map <cape>/<store> to a repo or { repo, folder }`);
	const bindings: Record<string, StoreBinding> = {};
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		if (!/^[^/]+\/[^/]+$/.test(key)) throw new Error(`${bridge.configPath}: store binding ${key} must be <cape>/<store>`);
		let repo: unknown, folder: unknown;
		if (typeof value === "string") {
			repo = value;
			folder = key;
		} else if (value && typeof value === "object" && !Array.isArray(value)) {
			const record = value as Record<string, unknown>;
			const extra = Object.keys(record).filter((part) => part !== "repo" && part !== "folder");
			if (extra.length) throw new Error(`${bridge.configPath}: ${key} binding takes only repo and folder`);
			repo = record.repo;
			folder = record.folder ?? key;
		}
		if (typeof repo !== "string" || !repo || typeof folder !== "string") throw new Error(`${bridge.configPath}: ${key} must bind to a repo or { repo, folder }`);
		bindings[key] = { repo, folder: normalizeFolder(folder, bridge.configPath, key) };
	}
	validateFolders(bindings, bridge.configPath);
	return bindings;
}

export function normalizeFolder(folder: string, label: string, key: string): string {
	if (folder === ".") return ".";
	if (isAbsolute(folder) || /^[A-Za-z]:/.test(folder)) throw new Error(`${label}: ${key} folder must be repo-relative, not ${folder}`);
	const posix = folder.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
	if (!posix || posix.split("/").some((part) => part === "" || part === "." || part === "..")) throw new Error(`${label}: ${key} folder must be normalized and may not contain . or ..`);
	return posix;
}

export function validateFolders(bindings: Record<string, StoreBinding>, label: string): void {
	const entries = Object.entries(bindings);
	for (const [key, binding] of entries) {
		const sameRepo = entries.filter(([, other]) => other.repo === binding.repo);
		if (binding.folder === "." && sameRepo.length !== 1) throw new Error(`${label}: folder . is allowed only when ${binding.repo} has one bound store`);
		for (const [otherKey, other] of sameRepo) {
			if (key >= otherKey) continue;
			const a = binding.folder, b = other.folder;
			if (a === "." || b === "." || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)) throw new Error(`${label}: ${key} at ${a} and ${otherKey} at ${b} overlap in repo ${binding.repo}`);
		}
	}
}

export function repoDoc(bridge: Bridge, ref: string): { id: string; name: string; remote: string; public: boolean } {
	const docs = existsSync(bridge.reposDir!) ? listKbDocs(bridge.reposDir!) : [];
	const doc = docs.find((candidate) => candidate.fm.name === ref || candidate.fm.id === ref || relative(bridge.dir, candidate.path).replace(/\\/g, "/") === ref);
	if (!doc) throw new Error(`broken store binding: no repo doc ${ref}; register it in ${bridge.reposDir} or run nosedive stores:bind again`);
	const meta = (doc.fm.meta ?? {}) as { remotes?: Record<string, unknown>; visibility?: unknown; public?: unknown };
	const origin = meta.remotes?.origin;
	if (typeof origin !== "string" || !origin) throw new Error(`broken store binding: repo ${ref} has no meta.remotes.origin; add it to ${doc.path}`);
	const remote = /^[a-z][a-z0-9+.-]*:\/\/|^git@/i.test(origin) || isAbsolute(origin) ? origin : resolve(bridge.dir, origin);
	return { id: String(doc.fm.id), name: String(doc.fm.name), remote, public: meta.visibility === "public" || meta.public === true };
}

function run(cwd: string, ...args: string[]) {
	return spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
}

function must(cwd: string, ...args: string[]): string {
	const result = run(cwd, ...args);
	if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${(result.stderr || result.stdout).trim()}`);
	return result.stdout.trim();
}

function ensureIdentity(dir: string): void {
	if (run(dir, "config", "user.name").status !== 0) must(dir, "config", "user.name", "nosedive store");
	if (run(dir, "config", "user.email").status !== 0) must(dir, "config", "user.email", "store@nosedive.local");
}

function ensureCheckout(dir: string, remote: string, demo: boolean): void {
	if (!existsSync(join(dir, ".git"))) {
		mkdirSync(dirname(dir), { recursive: true });
		const cloned = spawnSync("git", ["clone", "-q", remote, dir], { encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
		if (cloned.status !== 0) throw new Error(`broken store binding: could not make store dock from ${remote}: ${cloned.stderr.trim()}`);
	}
	const actual = must(dir, "remote", "get-url", "origin");
	if (resolveRemote(dir, actual) !== resolveRemote(dir, remote)) throw new Error(`broken store binding: store dock ${dir} points at ${actual}, not ${remote}; move the dock and retry`);
	if (run(dir, "symbolic-ref", "-q", "HEAD").status !== 0 || !must(dir, "symbolic-ref", "--short", "HEAD")) {
		must(dir, "checkout", "-q", "-B", "main");
	} else if (!must(dir, "symbolic-ref", "--short", "HEAD")) must(dir, "checkout", "-q", "-B", "main");
	const branch = must(dir, "symbolic-ref", "--short", "HEAD");
	if (branch !== "main") throw new Error(`broken store binding: store dock ${dir} is on ${branch}, not main; switch it to main and retry`);
	ensureIdentity(dir);
	if (demo) assertDemoRemote(remote);
}

function resolveRemote(cwd: string, remote: string): string {
	return isAbsolute(remote) ? normalize(remote) : /^[a-z][a-z0-9+.-]*:\/\/|^git@/i.test(remote) ? remote : resolve(cwd, remote);
}

function assertDemoRemote(remote: string): void {
	const demo = join(userDir(), "demo") + sep;
	const actual = resolve(remote);
	const bare = spawnSync("git", ["--git-dir", actual, "rev-parse", "--is-bare-repository"], { cwd: dirname(actual), encoding: "utf8" });
	if (!actual.startsWith(demo) || !existsSync(actual) || bare.status !== 0 || bare.stdout.trim() !== "true") throw new Error(`demo save refused: remote is not a local bare repo under ${join(userDir(), "demo")}: ${remote}`);
}

function demoCheckout(bridge: Bridge, cape: string, name: string): { dir: string; remote: string } {
	const root = demoStoreRoot(bridge, cape, name);
	const remote = join(root, "remote.git");
	const dir = join(root, "data");
	if (!existsSync(remote)) {
		mkdirSync(root, { recursive: true });
		const made = spawnSync("git", ["init", "-q", "--bare", "--initial-branch=main", remote], { encoding: "utf8" });
		if (made.status !== 0) throw new Error(`could not make demo store remote: ${made.stderr.trim()}`);
	}
	ensureCheckout(dir, remote, true);
	return { dir, remote };
}

function unpushed(dir: string): number {
	const base = run(dir, "rev-parse", "--verify", "origin/main").status === 0 ? "origin/main..HEAD" : "HEAD";
	const count = run(dir, "rev-list", "--count", base);
	return count.status === 0 ? Number(count.stdout.trim()) : 0;
}

export function conflictMarker(dir: string, key: string): string {
	return join(dir, ".git", `nosedive-store-conflict-${key.replace(/[^a-z0-9-]/gi, "-")}.json`);
}

async function locked<T>(repo: string, fn: () => Promise<T>): Promise<T> {
	const before = locks.get(repo) ?? Promise.resolve();
	let release!: () => void;
	const current = new Promise<void>((resolveLock) => { release = resolveLock; });
	const queued = before.then(() => current);
	locks.set(repo, queued);
	await before;
	try { return await fn(); } finally { release(); if (locks.get(repo) === queued) locks.delete(repo); }
}

async function saveStore(info: { key: string; dock: string; dir: string; folder: string; repo: string; remote: string; mode: StoreMode }, message?: string): Promise<SaveOutcome> {
	return locked(info.dock, async () => {
		if (info.mode === "demo") assertDemoRemote(info.remote);
		if (message !== undefined) {
			must(info.dock, "add", "-A", "--", info.folder);
			if (run(info.dock, "diff", "--cached", "--quiet", "--", info.folder).status !== 0) must(info.dock, "commit", "-q", "-m", message, "--", info.folder);
		}
		let held = unpushed(info.dock);
		if (!held) return { kind: "nothing", code: 10, line: `nothing to save in ${info.dir}` };
		const fetched = run(info.dock, "fetch", "-q", "origin", "main");
		if (fetched.status !== 0 && run(info.dock, "rev-parse", "--verify", "origin/main").status !== 0) {
			// An empty local bare remote has no main until the first push.
			const advertised = run(info.dock, "ls-remote", "--exit-code", "origin", "refs/heads/main");
			if (advertised.status !== 2) return heldOutcome(info, held, (fetched.stderr || fetched.stdout).trim());
		} else if (fetched.status !== 0) return heldOutcome(info, held, (fetched.stderr || fetched.stdout).trim());
		if (run(info.dock, "rev-parse", "--verify", "origin/main").status === 0) {
			const rebased = run(info.dock, "rebase", "--autostash", "origin/main");
			if (rebased.status !== 0) {
				const files = run(info.dock, "diff", "--name-only", "--diff-filter=U").stdout.trim().split(/\r?\n/).filter(Boolean);
				run(info.dock, "rebase", "--abort");
				writeFileSync(conflictMarker(info.dock, info.key), `${JSON.stringify({ files }, null, 2)}\n`);
				return { kind: "conflict", code: 12, line: `conflict, save stopped: ${info.dock}`, files };
			}
		}
		held = unpushed(info.dock);
		const pushed = run(info.dock, "push", "-q", "origin", "HEAD:main");
		if (pushed.status !== 0) return heldOutcome(info, held, (pushed.stderr || pushed.stdout).trim());
		rmSync(conflictMarker(info.dock, info.key), { force: true });
		return { kind: "pushed", code: 0, line: `pushed ${held} save(s) to ${info.repo}/main`, pushed: held };
	});
}

function heldOutcome(info: { key: string; dock: string }, held: number, reason: string): SaveOutcome {
	return { kind: "held", code: 11, line: `committed, push held (${held} unpushed): ${reason || "remote unavailable"}`, unpushed: held, reason: reason || "remote unavailable" };
}

/** Resolves one declared cape store and gives it the shared safe save operation. */
export function i01a2a3ff34b9788ba83288ff73a46a80(cape: Cape, name: string, options: { ctx?: Pick<Ctx, "cwd" | "out">; quiet?: boolean } = {}): CapeStore {
	const declaration = cape.stores?.find((candidate) => candidate.name === name);
	if (!declaration) throw new Error(`${cape.name} manifest does not declare store ${name}; it declares ${cape.stores?.map((each) => each.name).join(", ") || "no stores"}`);
	const bridge = hero(options.ctx);
	const key = storeKey(cape, name);
	const bindings = storeBindings(bridge);
	const binding = bindings[key];
	const forced = process.env.NOSEDIVE_DEMO === "1" && binding !== undefined;
	let mode: StoreMode, repo: string, folder: string, dock: string, dir: string, remote: string;
	if (!binding || forced) {
		mode = "demo";
		const demo = demoCheckout(bridge, capeName(cape), name);
		repo = "demo"; folder = "."; dock = demo.dir; dir = demo.dir; remote = demo.remote;
	} else {
		mode = "live";
		const doc = repoDoc(bridge, binding.repo);
		repo = doc.name; folder = binding.folder; remote = doc.remote;
		dock = storeDock(bridge, doc.id);
		ensureCheckout(dock, remote, false);
		dir = folder === "." ? dock : join(dock, ...folder.split("/"));
		mkdirSync(dir, { recursive: true });
	}
	const line = `${key}: ${mode}${forced ? " (forced by NOSEDIVE_DEMO=1; bound data is not shown)" : ""} ${dir}`;
	if (!options.quiet) (options.ctx?.out ?? console.log)(line);
	if ((process.env.NOSEDIVE_REQUIRE_LIVE === "1") && mode === "demo") throw new Error(`${key} is demo at ${dir}; run nosedive stores:bind ${key} <repo doc>`);
	const info = { key, dock, dir, folder, repo, remote, mode };
	return { dir, mode, repo, folder, forced, unpushed: unpushed(dock), save: (message) => saveStore(info, message) };
}

export const store = i01a2a3ff34b9788ba83288ff73a46a80;

export async function pushStore(cape: Cape, name: string, ctx?: Pick<Ctx, "cwd" | "out">): Promise<SaveOutcome> {
	const resolved = store(cape, name, { ctx, quiet: true });
	const bridge = hero(ctx), binding = storeBindings(bridge)[storeKey(cape, name)];
	const dock = resolved.folder === "." ? resolved.dir : resolve(resolved.dir, ...resolved.folder.split("/").map(() => ".."));
	const remote = must(dock, "remote", "get-url", "origin");
	ctx?.out(`${storeKey(cape, name)}: ${resolved.mode}${resolved.forced ? " (forced by NOSEDIVE_DEMO=1; bound data is not shown)" : ""} ${resolved.dir}`);
	return saveStore({ key: storeKey(cape, name), dock, dir: resolved.dir, folder: resolved.folder, repo: binding?.repo ?? "demo", remote, mode: resolved.mode });
}

export function heldSaves(dir: string): number {
	return existsSync(join(dir, ".git")) ? unpushed(dir) : 0;
}

export function storeDockHolds(dir: string): string | undefined {
	const held = heldSaves(dir);
	const conflicts = existsSync(join(dir, ".git")) ? readdirSync(join(dir, ".git")).filter((file) => file.startsWith("nosedive-store-conflict-")) : [];
	return held ? `${held} unpushed store save(s)` : conflicts.length ? "a stopped store conflict" : undefined;
}

export function writeBindings(bridge: Bridge, bindings: Record<string, StoreBinding>): void {
	validateFolders(bindings, bridge.configPath);
	const doc = parseDocument(readFileSync(bridge.configPath, "utf8"));
	const stable: Record<string, string | StoreBinding> = {};
	for (const [key, binding] of Object.entries(bindings)) stable[key] = binding.folder === key ? binding.repo : binding;
	doc.set("stores", stable);
	writeFileSync(bridge.configPath, doc.toString({ lineWidth: 0 }));
}

export function removeDemoStore(bridge: Bridge, cape: string, name: string): string {
	const root = demoStoreRoot(bridge, cape, name);
	const demoRoot = join(userDir(), "demo", bridge.id!) + sep;
	if (!(root + sep).startsWith(demoRoot)) throw new Error(`refusing to reset outside ${demoRoot}`);
	rmSync(root, { recursive: true, force: true });
	return root;
}
