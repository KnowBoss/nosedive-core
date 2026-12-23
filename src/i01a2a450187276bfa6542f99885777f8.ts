import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a141f869bf7f76b5bc81aa991ff9b9 as configuredCapes } from "./i01a141f869bf7f76b5bc81aa991ff9b9.ts";
import { bucketLabel, commitBuckets, orderBuckets, type CapeBucket } from "./i01a2a44ffa2c7020a9829f82294db460.ts";
import { i01a2a4501bc57d53bd10bce56c378808 as runPrePushGates, type DeclaredGate } from "./i01a2a4501bc57d53bd10bce56c378808.ts";

/** A hero's `commit-subjects` config: off, or the mechanical check on the branches its globs match. @see kb/01a2a450-1872-76bf-a654-2f99885777f8.md */
export type SubjectsConfig = { check: "mechanical" | "off"; branches: string[] };

/**
 * What one pushed ref is checked against: `repoDir`, the repo pushed from; `ref`, the ref pushed to, as messages name it; `head`, the commit
 * pushed; `exclude`, the commits already published, whose history is not checked; `branch`, the branch the globs are matched against,
 * `null` for a ref that is no branch (a tag), `undefined` when it cannot be told; `remote`, whose HEAD names the trunk.
 */
export type PushedRef = { repoDir: string; ref: string; head: string; exclude: string[]; branch: string | null | undefined; remote?: string; core: Cape };
/** `mode` is which check ran and `why` says why; `commits` is how many were checked. */
export type Verdict = { mode: "mechanical" | "crud"; why: string; commits: number; refusals: string[] };
/**
 * A range of commits to check as a push is checked: `dir`, any directory in the repo; `base` and `head`, revisions, the commits `head` has
 * and `base` lacks; `branch`, the branch the globs are matched against (`null` for none), else the branch `head` names; `remote`, whose
 * HEAD names the trunk, `origin` unless given; `core`, the running core.
 */
export type CommitRange = { dir: string; base: string; head: string; branch?: string | null; remote?: string; core: Cape };

/** Subjects of commits that only bookkeep, which never stand on a checked branch. */
const BOOKKEEPING = /^(?:crud|seed|pass)(?:\([^)]*\))?:/;

function git(repoDir: string, args: string[], input?: string) {
	return spawnSync("git", ["--no-replace-objects", ...args], { cwd: repoDir, encoding: "utf8", input, maxBuffer: 1 << 30 });
}

/** Reads `commit-subjects` from a config's text: absent, or a config that does not parse, is off; a mechanical check needs its branch globs. */
export function subjectsConfig(text: string | undefined, label: string): SubjectsConfig {
	let config: Record<string, unknown> | undefined;
	try {
		config = text === undefined ? undefined : ((parse(text) ?? {}) as Record<string, unknown>);
	} catch {
		// A config that does not parse turns nothing on; the hook goes on as it did before the check.
		return { check: "off", branches: [] };
	}
	const value = config?.["commit-subjects"];
	if (value === undefined || value === null) return { check: "off", branches: [] };
	if (typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: commit-subjects is a mapping, { check: mechanical, branches: [<glob>...] }`);
	const { check = "off", branches = [] } = value as Record<string, unknown>;
	if (check !== "mechanical" && check !== "off") throw new Error(`${label}: commit-subjects.check is mechanical or off, not ${JSON.stringify(check)}`);
	if (!Array.isArray(branches) || branches.some((glob) => typeof glob !== "string" || glob === "")) throw new Error(`${label}: commit-subjects.branches is a list of branch globs`);
	if (check === "mechanical" && branches.length === 0) throw new Error(`${label}: commit-subjects.check is mechanical, so commit-subjects.branches lists the branch globs it applies to`);
	return { check, branches: branches as string[] };
}

/** Whether a branch name matches a glob as `git branch --list` reads one: `*` matches any run of characters, `/` included, `?` one, `[...]` one of a set. */
export function branchMatches(branch: string, glob: string): boolean {
	let pattern = "";
	for (let at = 0; at < glob.length; at++) {
		const char = glob[at]!;
		if (char === "*") pattern += ".*";
		else if (char === "?") pattern += ".";
		else if (char === "[" && glob.indexOf("]", at + 2) > 0) {
			const end = glob.indexOf("]", at + 2);
			const set = glob.slice(at + 1, end);
			pattern += `[${set.startsWith("!") ? `^${set.slice(1)}` : set}]`;
			at = end;
		} else pattern += char.replace(/[\\^$.|+(){}[\]]/g, "\\$&");
	}
	return new RegExp(`^${pattern}$`).test(branch);
}

/** The trunk's ref: the branch the remote's HEAD names, as last fetched, else main and master. */
export function trunkRefs(repoDir: string, remote: string | undefined): string[] {
	const prefix = `refs/remotes/${remote}/`;
	const head = remote ? git(repoDir, ["symbolic-ref", "--quiet", `${prefix}HEAD`]) : undefined;
	const named = head?.status === 0 ? head.stdout.trim() : "";
	return named.startsWith(prefix) ? [`refs/heads/${named.slice(prefix.length)}`] : ["refs/heads/main", "refs/heads/master"];
}

/**
 * The verdict on one pushed ref: on a branch the hero's config at `head` names, every outgoing commit's subject against the bucket of its
 * files, then every worn cape's pre-push gates; on the trunk, any other branch and a tag, only `crud:` subjects. The pre-push hook calls
 * it for each pushed ref, and checkCommitSubjects for a range. @see kb/01a2a450-1872-76bf-a654-2f99885777f8.md
 */
export async function i01a2a450187276bfa6542f99885777f8(push: PushedRef): Promise<Verdict> {
	const { repoDir, ref, head } = push;
	const log = git(repoDir, ["log", "--no-show-signature", "--no-notes", "--reverse", "--format=%H%x1f%h%x1f%s", head, "--stdin", "--"], push.exclude.map((sha) => `^${sha}\n`).join(""));
	if (log.status !== 0) throw new Error(`cannot inspect commits for push to ${ref}: ${log.stderr?.trim() || log.error?.message || "git log failed"}`);
	const commits = log.stdout.split(/\r?\n/).filter(Boolean).map((line) => {
		const [sha, short, subject] = line.split("\x1f") as [string, string, string];
		return { sha, short, subject: subject ?? "" };
	});
	const configText = git(repoDir, ["show", `${head}:.nosedive/config.yaml`]);
	const config = subjectsConfig(configText.status === 0 ? configText.stdout : undefined, `.nosedive/config.yaml at ${head.slice(0, 12)}`);
	const why = (() => {
		if (config.check !== "mechanical") return "commit-subjects.check is not mechanical in the hero's config";
		if (push.branch === null) return `${ref} is no branch`;
		if (push.branch === undefined) return undefined;
		if (trunkRefs(repoDir, push.remote).includes(`refs/heads/${push.branch}`)) return `${push.branch} is the trunk`;
		if (!config.branches.some((glob) => branchMatches(push.branch!, glob))) return `${push.branch} matches none of commit-subjects.branches (${config.branches.join(", ")})`;
		return undefined;
	})();
	if (why !== undefined) {
		const blocked = commits.filter((commit) => commit.subject.startsWith("crud:")).map((commit) => `${commit.short} ${commit.subject}`);
		const refusals = blocked.length ? [`push to ${ref} blocked by crud: commit subjects:\n${blocked.join("\n")}\nRewrite them as feat(<name>): <commit-gist> before pushing.`] : [];
		return { mode: "crud", why, commits: commits.length, refusals };
	}

	const refusals: string[] = [];
	const bridge = findBridge(repoDir);
	const worn = bridge ? configuredCapes(bridge, push.core) : [];
	for (const cape of worn.filter((each) => !each.build)) {
		refusals.push(`push to ${ref} blocked: the ${cape.name} cape is worn but not built, so the buckets and pre-push gates it declares are unknown: run \`nosedive seed\``);
	}
	const capeBuckets: CapeBucket[] = worn.flatMap((cape) => Object.entries(cape.build?.buckets ?? {}).map(([file, bucket]) => ({ file, bucket, cape: cape.build?.shortName ?? cape.name })));
	const fix = worn.flatMap((cape) => cape.build?.fix ?? []).map((hint) => `\nFix: ${hint}`).join("");
	for (const commit of commits) {
		const { files } = commitBuckets(repoDir, commit.sha, capeBuckets);
		const quoted = JSON.stringify(commit.subject);
		if (BOOKKEEPING.test(commit.subject)) {
			refusals.push(`push to ${ref} blocked: ${commit.short} ${quoted} is bookkeeping; fold it into a bucket commit${fix}`);
			continue;
		}
		if (files.length === 0) continue;
		const buckets = orderBuckets(files.map((file) => file.bucket));
		const listed = buckets.flatMap((bucket) => files.filter((file) => file.bucket.prefix === bucket.prefix).map((file) => file.path)).join(", ");
		if (buckets.length > 1) {
			refusals.push(`push to ${ref} blocked: ${commit.short} spans buckets ${buckets.map(bucketLabel).join(", ")} (${listed}); split it into one commit per bucket${fix}`);
			continue;
		}
		const prefix = buckets[0]!.prefix;
		if (!commit.subject.startsWith(prefix)) refusals.push(`push to ${ref} blocked: ${commit.short} ${quoted} should be "${prefix} ..." (touches ${listed})${fix}`);
	}

	// Core's checks first, then each worn cape's gates, in worn order and each cape's in declaration order.
	const gates: DeclaredGate[] = worn.flatMap((cape) => {
		const clone = cape.build?.source ?? (bridge && cape.repo && !cape.repo.dir ? join(bridge.dir, ".nosedive", "capes", "src", cape.repo.id) : undefined);
		const dir = clone && existsSync(clone) ? clone : undefined;
		return (cape.build?.prePush ?? []).map((gate) => ({ cape: cape.build?.shortName ?? cape.name, gate, ...(dir ? { dir } : {}) }));
	});
	if (gates.length > 0) {
		const parent = commits[0] ? git(repoDir, ["rev-parse", "--verify", "--quiet", `${commits[0].sha}^`]) : undefined;
		const base = push.exclude.length === 1 ? push.exclude[0] : parent?.status === 0 ? parent.stdout.trim() : commits.length === 0 ? head : undefined;
		const range = base ? `${base}..${head}` : head;
		refusals.push(...(await runPrePushGates(gates, { repoDir, ref, range, commits: commits.map((commit) => commit.sha) })));
	}
	return { mode: "mechanical", why: push.branch === undefined ? "the branch cannot be told, so the check applies" : `${push.branch} matches commit-subjects.branches`, commits: commits.length, refusals };
}

/** The branch a revision names: a local or remote-tracking branch's name, `null` for a tag, `undefined` for a bare commit. */
function branchOf(repoDir: string, revision: string): string | null | undefined {
	const named = git(repoDir, ["rev-parse", "--symbolic-full-name", revision]);
	const full = named.status === 0 ? named.stdout.trim() : "";
	if (full.startsWith("refs/heads/")) return full.slice("refs/heads/".length);
	if (full.startsWith("refs/remotes/")) {
		const rest = full.slice("refs/remotes/".length);
		return rest.includes("/") ? rest.slice(rest.indexOf("/") + 1) : undefined;
	}
	if (full.startsWith("refs/tags/")) return null;
	return undefined;
}

/**
 * The pre-push hook's verdict on a range of commits, for a cape or a CI script that imports it: against the hero's config at `head`, on a
 * branch its globs match, each subject against its files' bucket and every worn cape's pre-push gates; elsewhere `crud:` subjects only.
 * It returns every refusal rather than throwing on one. @see kb/01a2a450-1872-76bf-a654-2f99885777f8.md
 */
export async function checkCommitSubjects(range: CommitRange): Promise<Verdict> {
	const top = git(range.dir, ["rev-parse", "--show-toplevel"]);
	if (top.status !== 0) throw new Error(`checkCommitSubjects runs in a git repo, and ${range.dir} is in none`);
	const repoDir = top.stdout.trim();
	const commit = (revision: string) => {
		const resolved = git(repoDir, ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`]);
		if (resolved.status !== 0) throw new Error(`${revision} names no commit in ${repoDir}`);
		return resolved.stdout.trim();
	};
	const [base, head] = [commit(range.base), commit(range.head)];
	const branch = range.branch !== undefined ? range.branch : branchOf(repoDir, range.head);
	return i01a2a450187276bfa6542f99885777f8({
		repoDir,
		ref: typeof branch === "string" ? `refs/heads/${branch}` : range.head,
		head,
		exclude: [base],
		branch,
		remote: range.remote ?? "origin",
		core: range.core,
	});
}
