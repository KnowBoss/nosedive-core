import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { i01a1335480147d0686528aee80f8ee34 as namespacedUuid } from "./i01a1335480147d0686528aee80f8ee34.ts";
import { i01a1335482437c9eb145885f65f12aa1 as matchUsage } from "./i01a1335482437c9eb145885f65f12aa1.ts";
import { i01a1337c825f7457b879d5c039ffeccd as findCape } from "./i01a1337c825f7457b879d5c039ffeccd.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge, insideWorkspace } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { COMMIT, i01a141f869bf7f76b5bc81aa991ff9b9 as configuredCapes, providers, type ConfiguredCape } from "./i01a141f869bf7f76b5bc81aa991ff9b9.ts";
import { i01a14fb092177d36a478d40a47166c97 as gateUsage } from "./i01a14fb092177d36a478d40a47166c97.ts";
import { i01a14fb79db47f8b94d5196027008697 as buildBase } from "./i01a14fb79db47f8b94d5196027008697.ts";
import { i01a1335487e477549d84a6fc2c901bf6 as describeCapeSource } from "./i01a1335487e477549d84a6fc2c901bf6.ts";
import { i01a204bc1c1c7395b331c57a3a342b05 as legacyHeroGuard } from "./i01a204bc1c1c7395b331c57a3a342b05.ts";
import { i01a13a6aba3a763595bd67a4ee4d47bf as findRoot } from "./i01a13a6aba3a763595bd67a4ee4d47bf.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig, selectRoot } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import type { EditedDoc, KbEdit } from "./i01a14ab1d36771eea2bc6f13bdeb0526.ts";

export type Ctx = {
	cwd: string;
	out(text: string): void;
	err(text: string): void;
	stdin(): Promise<string>;
	capes: Cape[];
	/** A command with a documented nonzero result sets this without throwing. */
	exitCode?: number;
};

/** An option family's values, `--meta:<key> <value>`, are keyed by the family's name and colon (`meta:`), each key's value by its key. */
export type Args = Record<string, string | string[] | boolean | Record<string, string> | undefined>;

/** `gate` is set when pass calls a gate: what its usage impl takes. */
export type ActionCall = { usage: string; args: Args; ctx: Ctx; gate?: GateCtx };

/** What a usage's jsdoc block says, as describe-cape-source reads it. */
export type UsageDescription = {
	summary: string;
	body?: string;
	params?: { name: string; text: string }[];
	returns?: string;
	/** Its `@nosedive-<key> <value>` tags, in order. */
	attributes?: { key: string; value: string }[];
};

export type CapeDoc = {
	kind: "action" | "function";
	name: string;
	gist: string;
	/** `description` is absent when the usage's file has no block, and in a build that predates blocks. */
	usages: { id: string; text: string; description?: UsageDescription }[];
	/** False for an action under another action: it runs by name, and help does not list it. */
	top: boolean;
	/** The whole doc, frontmatter included. */
	text: string;
	body: string;
};

export type Cape = {
	id: string;
	/** The seeded id of the repo it is built from, which owns its kinds. */
	owner?: string;
	/** Its repo's name in a hero's repo docs: its long name. */
	name: string;
	/** Its cape root doc's name: its short name. */
	shortName?: string;
	/** Where its source is checked out, when it is run from source. */
	repoDir?: string;
	commit: string;
	version: string;
	/** The oldest core version this cape can run on. */
	minimumCore?: string;
	/** Data stores declared by the cape root. */
	stores?: CapeStoreDeclaration[];
	docs: Record<string, CapeDoc>;
	index: Record<string, unknown>;
	/** Each kind the cape declares: its name, to its declaration's meta (schema, dropWhen) and links. */
	kinds: Record<string, unknown>;
	/** The values its source files export besides their default functions, which a cape that imports them from it is given. */
	named?: Record<string, unknown>;
	/** A module exporting the cape's functions by their ids, for code running outside this process. */
	url?: string;
};

export type CapeStoreDeclaration = { name: string; kind: string; purpose: string };

/** What a gate is called with when a doc passes through it. It throws to fail, and nothing the pass edited is written. */
export type GateCtx = {
	core: Cape;
	/** Every configured cape that is built; core is `core`. */
	capes: Cape[];
	bridge: Bridge;
	/** The doc passing through, as the pass's edit holds it; `doc.repoDir` is the repo it lives in. */
	doc: EditedDoc;
	/** What the gate's usage matched, besides the sect and its quid. */
	args: Args;
	edit: KbEdit;
	/** Applies one crud edit, named as its flag, in the pass's edit: `crud(quid, "meta", { trunk: "main" })`. */
	crud(quid: string, key: string, value: unknown): void;
	/** Mints a doc into a kb directory for the pass, as mint-kb-doc does, ready for `crud`; removed again if the pass fails. */
	mint(kbDir: string, doc: { kind: string; gist: string; name?: string; title?: string }): { id: string; name: string; path: string };
	/** For a crud gate: when it runs, and the doc as it was and as it will be, either missing for a mint or a drop (see crud-gates). */
	when?: "before" | "after";
	before?: { fm: Record<string, unknown>; body: string };
	after?: { fm: Record<string, unknown>; body: string };
	/** For a hook gate run by `runHookGates`: what the calling action gave it, whatever that action's sect defines (see hook-gates). */
	extra?: unknown;
	/**
	 * For a pass gate: asks for `fn` to be called once the pass has committed, with each commit it made, its repo's directory and its sha.
	 * Calls run in the order asked, once, after every repo's commit; none when the pass fails or commits nothing. A `fn` that throws
	 * leaves the commit made: pass prints what it committed, then the failure on stderr, exits 1, and still calls the `fn`s after it.
	 * Absent for a crud gate, and on a core older than this: a gate that may run on one checks `ctx.committed` first.
	 */
	committed?(fn: (commits: { repoDir: string; sha: string }[]) => void | Promise<void>): void;
	out(text: string): void;
	err(text: string): void;
};

/** Runs one command line, core's actions first and never shadowed; returns the exit code. */
export async function i01a1336a958f71c7beec4db3195c7966(argv: string[], ctx: Ctx): Promise<number> {
	const base = process.env.NOSEDIVE_AT;
	try {
		// Git invokes this before hero lookup, including from linked worktrees.
		if (argv[0] === "pre-push.hook") {
			await checkPushSubjects(argv[1], argv[2], ctx);
			return 0;
		}
		// A workspace checkout is never a hero, so nothing acts on one by running inside it.
		const inside = process.env.NOSEDIVE_HERO ? undefined : insideWorkspace(ctx.cwd);
		// A September hero is for September nosedive: every command line, help included, is refused before anything else runs, in the hero the rest would act through.
		// A kept checkout of one gets this refusal, not the checkout's: 2026.9.18 ran there, and has no --at.
		const refusal = legacyHeroGuard(argv, ctx.cwd, inside?.hero.dir);
		if (refusal) throw new Error(refusal);
		if (inside) {
			const name = basename(inside.checkout);
			throw new Error(`${name} is checked out in ${inside.hero.dir}'s workspace, and a checkout is never a hero: run nosedive from ${inside.hero.workspace} (with --at ./${name} to write into it), or set NOSEDIVE_HERO`);
		}
		// --at <target> selects the target: a root, whose capes the action runs with, or any directory for crud to write into.
		if (argv[0] === "--at") {
			const wanted = argv[1];
			const bridge = findBridge(ctx.cwd);
			if (!wanted || !bridge) throw new Error(`--at names one of the hero's roots or a directory in it, and ${wanted ?? "nothing"} is none`);
			const dir = resolve(ctx.cwd, wanted);
			const inHero = [bridge.dir, bridge.workspace].some((parent) => parent !== undefined && !relative(parent, dir).startsWith("..") && !isAbsolute(relative(parent, dir)));
			if (selectRoot(bridge.roots, wanted)) process.env.NOSEDIVE_AT = wanted;
			else if (inHero && ((existsSync(dir) && statSync(dir).isDirectory()) || (argv[2] === "seed" && !existsSync(dir)) || (argv[2] === "dock" && dir === bridge.workspace && !existsSync(dir)))) process.env.NOSEDIVE_AT = dir;
			else throw new Error(`--at names one of the hero's roots, by quid, name or directory, or a directory in the hero or its workspace, and ${wanted} is none`);
			argv = argv.slice(2);
		}
		// <cape>:<action> picks whose action runs: core's, the hero's own, or a worn cape's.
		const prefixed = /^([^:]+):([^:]+)$/.exec(argv[0] ?? "");
		const only = prefixed?.[1];
		if (prefixed) argv = [prefixed[2]!, ...argv.slice(1)];
		const [name, ...rest] = argv;
		if (name === undefined || name === "help" || name === "--help") {
			ctx.out(await renderActions(ctx, rest.includes("--more")));
			return 0;
		}
		const core = ctx.capes[0]!;
		let found = !only || only === core.name ? findAction([core], name) : undefined;
		if (only === core.name && !found) throw new Error(`${core.name} has no action ${name}`);
		const bridge = found ? undefined : findBridge(ctx.cwd);
		const base = bridge && (!only || only === findRoot(bridge.dir, "cape")?.fm.name) ? await buildBase(bridge, core) : undefined;
		if (base) {
			found = findAction([base], name);
			if (found) ctx.capes = [core, base, ...ctx.capes.slice(1)];
			else if (only) throw new Error(`${only} has no action ${name}`);
		}
		if (!found) {
			const cape = await findCape(ctx, name, core, only);
			if (cape) {
				ctx.capes = [...ctx.capes, cape];
				found = findAction([cape], name);
				if (!found) throw new Error(`the ${cape.name} cape was built with ${name}, but its bundle has no such action`);
			}
		}
		if (!found) {
			const hint = seedHint(ctx, name, core);
			if (hint?.cape) throw new Error(hint.text);
			throw new Error(`unknown action: ${name}${hint ? `\n${hint.text}` : ""}\n\n${await renderActions(ctx, false)}`);
		}
		const { cape, docId, doc } = found;
		if (cape.minimumCore && core.version !== "source" && compareCoreVersions(core.version, cape.minimumCore) < 0) throw new Error(`${cape.name} needs core ${cape.minimumCore} or newer; this is core ${core.version}`);
		if (gateUsage(doc.usages[0]?.text ?? "")) throw new Error(`${name} is a gate: \`nosedive ${doc.usages[0]!.text}\``);
		// An action that takes its command line as it is reads its own --help.
		const raw = doc.usages.some((usage) => /<argv>\.\.\.\]?$/.test(usage.text));
		if (!raw && rest[0] === "--help") {
			ctx.out(renderHelp(doc, rest.slice(1)));
			return 0;
		}
		const matched = matchUsage(
			doc.usages.map((usage) => usage.text),
			argv,
		);
		const entry = cape.index[namespacedUuid(docId, cape.id)];
		if (typeof entry !== "function") throw new Error(`${cape.name} has no entrypoint for ${name}`);
		await entry({ usage: `u${doc.usages[matched.index]!.id}`, args: matched.args, ctx });
		return ctx.exitCode ?? 0;
	} catch (err) {
		ctx.err(`nosedive: ${err instanceof Error ? err.message : String(err)}`);
		return 1;
	} finally {
		// --at holds for this command line only, as helm runs many in one process.
		if (base === undefined) delete process.env.NOSEDIVE_AT;
		else process.env.NOSEDIVE_AT = base;
	}
}

function compareCoreVersions(left: string, right: string): number {
	const parts = (value: string) => value.match(/\d+/g)?.map(Number) ?? [];
	const a = parts(left), b = parts(right);
	for (let at = 0; at < Math.max(a.length, b.length); at++) {
		const difference = (a[at] ?? 0) - (b[at] ?? 0);
		if (difference) return difference;
	}
	return 0;
}

/** What to run when a worn cape is not built, or its build is older than its source. */
export const SEED = "run `nosedive seed`";

/**
 * Why an action no build provides may still be one: the worn cape whose source declares it, unbuilt or built before it was added,
 * else every worn cape that is not built, whose actions nothing can know yet.
 */
function seedHint(ctx: Ctx, name: string, core: Cape): { text: string; cape?: string } | undefined {
	const bridge = findBridge(ctx.cwd);
	let worn: ConfiguredCape[] = [];
	try {
		worn = bridge ? configuredCapes(bridge, core) : [];
	} catch {
		return undefined;
	}
	for (const cape of worn) {
		// A repo cape's source is its clone under .nosedive, a local cape's where it lies; a fresh clone of a hero has no clone yet.
		const dir = cape.build?.source ?? cape.repo?.dir ?? (cape.repo ? join(bridge!.dir, ".nosedive", "capes", "src", cape.repo.id) : undefined);
		if (!dir || !existsSync(dir) || !declares(dir, name)) continue;
		const why = cape.build ? "whose build is older than its source" : "which is not built";
		return { cape: cape.name, text: `${name} is an action of the ${cape.name} cape, ${why}: ${SEED}` };
	}
	const unbuilt = worn.filter((cape) => !cape.build).map((cape) => cape.name);
	if (unbuilt.length === 0) return undefined;
	return { text: `${unbuilt.length === 1 ? "a worn cape is" : "worn capes are"} not built, so ${unbuilt.length === 1 ? "its" : "their"} actions are unknown (${unbuilt.join(", ")}): ${SEED}` };
}

/** Whether a cape's source declares a top-level action of that name. */
function declares(dir: string, name: string): boolean {
	try {
		return Object.values(describeCapeSource(dir).docs).some((doc) => doc.top && doc.kind === "action" && doc.name === name && !gateUsage(doc.usages[0]?.text ?? ""));
	} catch {
		return false;
	}
}

/** The ctx of a real command line. Git's hook always acts on the checkout Git ran it in. */
export function consoleCtx(capes: Cape[]): Ctx {
	return {
		cwd: process.env.NOSEDIVE_HERO && process.argv[2] !== "pre-push.hook" ? resolve(process.env.NOSEDIVE_HERO) : process.cwd(),
		capes,
		out: (text) => process.stdout.write(`${text}\n`),
		err: (text) => process.stderr.write(`${text}\n`),
		stdin: async () => {
			let text = "";
			for await (const chunk of process.stdin) text += chunk;
			return text;
		},
	};
}

/**
 * Reject temporary CRUD subjects in the commit range of each update Git passes on stdin. In a hero, also reject a local
 * branch of another name pushed to the trunk.
 */
async function checkPushSubjects(remote: string | undefined, destination: string | undefined, ctx: Ctx): Promise<void> {
	const git = (args: string[], input?: string) => spawnSync("git", ["--no-replace-objects", ...args], {
		cwd: ctx.cwd, encoding: "utf8", input,
	});
	const trunks = heroTrunks(remote, ctx.cwd, git);
	// Consult the push URL once when Git supplies no usable old commit. Tracking
	// refs may be stale or describe a different server. If lookup fails, scan all history.
	let published: string | undefined;
	function publishedExclusions(): string {
		if (!destination) return "";
		const advertised = spawnSync("git", ["ls-remote", "--", destination], {
			cwd: ctx.cwd, encoding: "utf8", timeout: 15_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
		});
		if (advertised.status !== 0) return "";
		const objects = new Set(advertised.stdout.split(/\r?\n/).flatMap((line) => {
			const oid = /^([0-9a-f]+)\t/.exec(line)?.[1];
			return oid ? [`${oid}^{commit}\n`] : [];
		}));
		if (!objects.size) return "";
		const known = git(["cat-file", "--batch-check=%(objecttype) %(objectname)"], [...objects].join(""));
		if (known.status !== 0) return "";
		return known.stdout.split(/\r?\n/).flatMap((line) => {
			const oid = /^commit ([0-9a-f]+)$/.exec(line)?.[1];
			return oid ? [`^${oid}\n`] : [];
		}).join("");
	}
	for (const line of (await ctx.stdin()).split(/\r?\n/)) {
		if (!line.trim()) continue;
		const update = /^(\S+) ([0-9a-f]+) (\S+) ([0-9a-f]+)$/.exec(line);
		if (!update) throw new Error("invalid ref update from Git's pre-push hook");
		const localRef = update[1]!;
		const localOid = update[2]!;
		const remoteRef = update[3]!;
		const remoteOid = update[4]!;
		if (/^0+$/.test(localOid)) continue;
		// push.default=upstream sends a branch to whatever it tracks, so a branch of another name tracking the trunk lands on it.
		if (trunks.includes(remoteRef) && localRef.startsWith("refs/heads/") && localRef !== remoteRef) {
			const branch = localRef.slice("refs/heads/".length);
			const trunk = remoteRef.slice("refs/heads/".length);
			throw new Error(`push to ${remoteRef} blocked: the local branch ${branch} would land on the trunk ${trunk} (a branch that tracks ${trunk} pushes there under push.default=upstream).\nPush it to its own name: git push -u ${remote ?? "origin"} HEAD:refs/heads/${branch}`);
		}
		const localTip = git(["rev-parse", "--verify", "--quiet", `${localOid}^{commit}`]);
		if (localTip.status !== 0) {
			// A tag can point to a tree or blob, which introduces no commits.
			if (git(["cat-file", "-t", `${localOid}^{}`]).status === 0) continue;
			throw new Error(`cannot inspect ${localOid} for push to ${remoteRef}`);
		}
		const remoteTip = git(["rev-parse", "--verify", "--quiet", `${remoteOid}^{commit}`]);
		const exclusions = remoteTip.status === 0 ? `^${remoteTip.stdout.trim()}\n` : (published ??= publishedExclusions());
		const log = git(
			["log", "--no-show-signature", "--no-notes", "--format=%h %s", "--grep=^crud:", localTip.stdout.trim(), "--stdin", "--"],
			exclusions,
		);
		if (log.status !== 0) throw new Error(`cannot inspect commits for push to ${remoteRef}: ${log.stderr?.trim() || log.error?.message || "git log failed"}`);
		const blocked = log.stdout.split(/\r?\n/).filter((commit) => /^[0-9a-f]+ crud:/.test(commit));
		if (blocked.length) {
			throw new Error(`push to ${remoteRef} blocked by crud: commit subjects:\n${blocked.join("\n")}\nRewrite them as feat(<name>): <commit-gist> before pushing.`);
		}
	}
}

/**
 * The remote refs a local branch of another name may not be pushed to: the trunk, when the checkout is a hero's (its config
 * names a workspace), else none. The trunk is the branch the remote's HEAD names, as last fetched, else main and master.
 */
function heroTrunks(remote: string | undefined, cwd: string, git: (args: string[]) => { status: number | null; stdout: string }): string[] {
	let hero = false;
	try {
		hero = readRepoConfig(cwd)?.workspace !== undefined;
	} catch {
		// A config nosedive can't read is no hero's to guard; the push goes on as it would without the hook.
	}
	if (!hero) return [];
	const prefix = `refs/remotes/${remote}/`;
	const head = remote ? git(["symbolic-ref", "--quiet", `${prefix}HEAD`]) : undefined;
	const named = head?.status === 0 ? head.stdout.trim() : "";
	return named.startsWith(prefix) ? [`refs/heads/${named.slice(prefix.length)}`] : ["refs/heads/main", "refs/heads/master"];
}

function findAction(capes: Cape[], name: string) {
	for (const cape of capes) {
		const docId = cape.index[namespacedUuid(name, cape.id)];
		if (typeof docId !== "string") continue;
		const doc = cape.docs[docId];
		if (doc?.kind === "action") return { cape, docId, doc };
	}
	return undefined;
}

/** Core's top-level actions, then each worn cape's, as its build recorded them, grouped by cape under its name; `more` adds its version and where each was built from. */
export async function renderActions(ctx: Ctx, more: boolean): Promise<string> {
	const core = ctx.capes[0]!;
	const groups: [string, [string, string][]][] = [];
	const coreRows = Object.values(core.docs).flatMap((doc): [string, string][] => (doc.top && doc.kind === "action" && !gateUsage(doc.usages[0]?.text ?? "") ? [[doc.name, doc.gist]] : []));
	groups.push([`${core.shortName ?? core.name}${more ? ` ${core.version}\n  ${core.commit.slice(0, 12)}, id ${core.id}` : ""}`, coreRows]);
	const bridge = findBridge(ctx.cwd);
	// The hero's own commands, read from its docs: listing them needs no build.
	const root = bridge && findRoot(bridge.dir, "cape");
	if (bridge && root) {
		const rows = Object.values(describeCapeSource(bridge.dir, true).docs).flatMap((doc): [string, string][] =>
			doc.top && doc.kind === "action" && !gateUsage(doc.usages[0]?.text ?? "") && !coreRows.some(([taken]) => taken === doc.name) ? [[doc.name, doc.gist]] : [],
		);
		if (rows.length > 0) groups.push([String(root.fm.name), rows]);
	}
	const worn = bridge ? configuredCapes(bridge, core) : [];
	const shortOf = (each: (typeof worn)[number]) => each.build?.shortName ?? each.name;
	for (const cape of worn) {
		// Core's actions are never shadowed, so a cape's action of the same name is not listed; nor is one a worn cape supersedes, which its superseder lists.
		const rows = Object.entries(cape.build?.actions ?? {}).flatMap(([name, gist]): [string, string][] => {
			if (coreRows.some(([taken]) => taken === name)) return [];
			const { dropped } = providers(worn, name);
			if (dropped.includes(cape)) return [];
			const standsFor = dropped.filter((other) => cape.build?.supersedes?.includes(other.build?.owner ?? ""));
			return [[name, more && standsFor.length > 0 ? `${gist} (in place of ${standsFor.map(shortOf).join(", ")}'s)` : gist]];
		});
		const build = cape.build;
		// Built from the ref the link follows, at its pin: a link whose own ref is a commit follows nothing, so it is just pinned.
		const from = build ? (build.source ?? (COMMIT.test(cape.follow) ? "pinned" : cape.follow || "trunk")) : "";
		const header = build ? `${build.shortName ?? cape.name}${more ? ` ${build.version}\n  ${from} at ${build.commit.slice(0, 12)}, repo ${cape.repo?.id ?? "unregistered"}` : ""}` : cape.name;
		groups.push([header, build ? rows : [["", `not built: ${SEED}`]]]);
	}
	const width = Math.max(0, ...groups.flatMap(([, rows]) => rows.map(([name]) => name.length)));
	const lines = groups.flatMap(([name, rows]) => [
		"",
		name,
		...rows.sort(([a], [b]) => a.localeCompare(b)).map(([action, gist]) => (action ? `  ${action.padEnd(width)}  ${gist}` : `  ${gist}`)),
	]);
	return ["Usage: nosedive [--at <target>] <action> [<args>]", ...lines, "", `nosedive <action> --help for its usages${more ? "" : "; nosedive --help --more for each cape's version and where it was built from"}.`].join("\n");
}

/** What `--help` printed after it: `--more`, which may name one usage by its hash, or nothing. */
function renderHelp(doc: CapeDoc, args: string[]): string {
	const more = args[0] === "--more";
	if (more && args.length > 1) return usageHelp.block(usageHelp.find(doc.usages, args.slice(1), doc.name), doc.gist);
	const lines = [doc.gist, "", ...doc.usages.flatMap((usage) => usageHelp.lines(usage, more))];
	const section = /(?:^|\n)## Usage\n([\s\S]*?)(?=\n## |$)/.exec(doc.body)?.[1]?.trim();
	if (more) lines.push("", section ?? "Its doc has no ## Usage section.");
	lines.push("", usageHelp.pointer(doc.name, more));
	return lines.join("\n");
}

type HelpUsage = { id: string; text: string; description?: UsageDescription };

/** How help shows a usage and the jsdoc block behind it, for an action's `--help` and for pass's (usage-help-from-jsdoc). */
export const usageHelp = {
	/** The hash help gives a usage: `u` and the first 8 hex digits of its id. */
	hash: (usage: { id: string }) => `u${usage.id.slice(0, 8)}`,

	/** A usage as listed, indented, with its summary under it; with `more`, its `@nosedive-` attributes as `<key>: <value>` and its hash too. */
	lines(usage: HelpUsage, more: boolean, indent = "  "): string[] {
		const under = `${indent}  `;
		const { summary, attributes = [] } = usage.description ?? {};
		return [
			`${indent}${usage.text}`,
			...(summary ? [`${under}${summary}`] : []),
			...(more ? [...attributes.map(({ key, value }) => `${under}${key}: ${value}`), `${under}hash: ${usageHelp.hash(usage)}`] : []),
		];
	},

	/** The last line of a listing, which says what `--help --more` is for. */
	pointer: (action: string, more: boolean) =>
		more ? `nosedive ${action} --help --more <u-hash> prints the rest of a usage's block.` : `nosedive ${action} --help --more for each usage's attributes and hash.`,

	/** One usage's whole block; a usage with no block shows the gist and says so. */
	block(usage: HelpUsage, gist: string): string {
		const { summary, body, params = [], returns, attributes = [] } = usage.description ?? {};
		const width = Math.max(0, ...params.map(({ name }) => name.length));
		const lines = [usage.text, `hash: ${usageHelp.hash(usage)}`, "", summary || (usage.description ? "" : gist)];
		if (body) lines.push("", body);
		if (!usage.description) lines.push("", "Its impl file has no jsdoc block.");
		if (params.length > 0) lines.push("", "Params", ...params.map(({ name, text }) => `  ${name.padEnd(width)}  ${text}`.trimEnd()));
		if (returns) lines.push("", "Returns", `  ${returns}`);
		if (attributes.length > 0) lines.push("", ...attributes.map(({ key, value }) => `${key}: ${value}`));
		return lines.join("\n");
	},

	/** The one usage a hash, or any prefix of it of 4 or more hex digits after the `u`, names; a hash that names none, or more than one, is refused, naming the usages. */
	find<T extends HelpUsage>(usages: T[], args: string[], action: string): T {
		const given = /^u([0-9a-f]{4,})$/i.exec(args[0] ?? "");
		if (args.length !== 1 || !given) throw new Error(`--help --more takes one usage hash, u and at least 4 hex digits, as \`nosedive ${action} --help --more\` lists them`);
		const names = (some: T[]) => some.map((usage) => `  ${usageHelp.hash(usage)}  ${usage.text}`).join("\n");
		const unique = usages.filter((usage, at) => usages.findIndex((other) => other.id === usage.id) === at);
		const matches = unique.filter((usage) => usage.id.startsWith(given[1]!.toLowerCase()));
		if (matches.length === 1) return matches[0]!;
		if (matches.length === 0) throw new Error(`no usage of ${action} has a hash starting u${given[1]}; its usages:\n${names(unique)}`);
		throw new Error(`u${given[1]} starts the hash of ${matches.length} usages of ${action}; give more of it:\n${names(matches)}`);
	},
};
