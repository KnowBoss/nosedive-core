import { spawnSync } from "node:child_process";
import { basename, join, posix, relative, sep } from "node:path";
import { i01a1335482f876d6808aec457f512e80 as readKbDoc } from "./i01a1335482f876d6808aec457f512e80.ts";
import { i01a13dee4b1d78f7a699c3777bf63587 as readRepoConfig } from "./i01a13dee4b1d78f7a699c3777bf63587.ts";
import { i01a1901e263b7209a4b5f39a71c568b3 as featWalk, linkedIds, type FeatWalk, type HeroDoc } from "./i01a1901e263b7209a4b5f39a71c568b3.ts";
import { INSTRUCTION_FILES } from "./i01a19f5c60f879c28541aa6759d2b221.ts";

/** Where a bucket's commits go in a compacted branch, first to last. @see kb/01a2a44f-fa2c-7020-a982-9f82294db460.md */
const KIND_ORDER = ["hero", "root", "feat", "cape", "agents", "misc"] as const;

export type BucketKind = (typeof KIND_ORDER)[number];
/**
 * One bucket a touched file falls in. `prefix` is what a commit of it starts its subject with, colon included (`root(hero):`);
 * `rank` orders buckets of one kind: a root's place in `roots:`, a cape bucket's in the worn capes' declarations, else 0.
 */
export type Bucket = { kind: BucketKind; name: string; prefix: string; rank: number };
/** A file name a worn cape declares as a bucket, at any depth, in worn-cape order. */
export type CapeBucket = { file: string; bucket: string; cape: string };
/** A repo's files as one commit holds them: their paths from its top, `/`-separated, and each one's text. */
export type TreeView = { dir: string; files: string[]; read(path: string): string | undefined };
/** A commit's touched files, each in its bucket: an added or changed file as the commit holds it, a deleted one as its parent did. */
export type CommitBuckets = { sha: string; short: string; subject: string; files: { path: string; bucket: Bucket }[] };

const QUID_DOC = /^(?:(.*)\/)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md$/;
/** Repo docs at the top of a repo, which belong to the hero. */
const REPO_DOCS = /^(?:README\.md|CONTRIBUTING\.md|LICENSE[^/]*|\.gitignore|\.gitattributes)$/;

const isParent = (rel: unknown) => typeof rel === "string" && rel.startsWith("parent.");

/**
 * The bucket of each file of a tree: a file name a worn cape declares or an agent instruction file, then a feat a kb doc's
 * nearest `parent.*` chain reaches, then a config root's tree by links or folder, then the hero, then misc. @see kb/01a2a44f-fa2c-7020-a982-9f82294db460.md
 */
export function i01a2a44ffa2c7020a9829f82294db460(tree: TreeView, capeBuckets: CapeBucket[] = []): (path: string) => Bucket {
	const configText = tree.read(".nosedive/config.yaml");
	const bridge = configText === undefined ? undefined : readRepoConfig(tree.dir, configText);
	const rel = (abs: string) => relative(tree.dir, abs).split(sep).join("/");
	const roots = (bridge?.roots ?? []).map((root, at) => ({ ...root, at, rel: rel(root.dir) }));
	const primary = bridge?.root;
	const docDirs = new Set([".nosedive/kinds", ".nosedive/repos", ...roots.map((root) => root.rel), ...(bridge ? [rel(bridge.kbDir)] : [])]);
	const paths = new Map<string, string>();
	for (const file of tree.files) {
		const match = QUID_DOC.exec(file);
		if (match && docDirs.has(match[1] ?? "")) paths.set(match[2]!, file);
	}
	const docs = new Map<string, HeroDoc | undefined>();
	const find = (id: string): HeroDoc | undefined => {
		if (!docs.has(id)) {
			const path = paths.get(id);
			const text = path === undefined ? undefined : tree.read(path);
			let doc: HeroDoc | undefined;
			try {
				if (path !== undefined && text !== undefined) doc = { ...readKbDoc(text, path), path: join(tree.dir, path), text, repoDir: tree.dir, kbDir: join(tree.dir, posix.dirname(path)) };
			} catch {
				// A doc that does not read links nothing and owns nothing.
			}
			docs.set(id, doc);
		}
		return docs.get(id);
	};
	let walk: FeatWalk | undefined;
	const feats = () => (walk ??= bridge ? featWalk(bridge, find) : { feats: new Map(), docs: new Map() });
	const isRoot = (id: string) => roots.some((root) => root.id === id);

	const featOf = (id: string): string | undefined => {
		const seen = new Set<string>();
		for (let at: string | undefined = id; at !== undefined && !seen.has(at); ) {
			seen.add(at);
			const name = feats().feats.has(at) ? find(at)?.fm.name : undefined;
			if (name !== undefined && name !== null && String(name) !== "") return String(name);
			if (isRoot(at)) return undefined;
			const doc = find(at);
			at = doc ? linkedIds(doc).find((link) => isParent(link.rel))?.id : undefined;
		}
		return undefined;
	};

	// Every doc a root reaches by links other than parent.*, never through another root.
	const reached = new Map<string, Set<string>>();
	const reachOf = (rootId: string): Set<string> => {
		let seen = reached.get(rootId);
		if (seen) return seen;
		seen = new Set();
		const queue = [rootId];
		while (queue.length > 0) {
			const at = queue.shift()!;
			if (seen.has(at)) continue;
			seen.add(at);
			const doc = find(at);
			for (const link of doc ? linkedIds(doc) : []) {
				if (isParent(link.rel) || (isRoot(link.id) && link.id !== rootId) || seen.has(link.id)) continue;
				queue.push(link.id);
			}
		}
		reached.set(rootId, seen);
		return seen;
	};

	const under = (dir: string, path: string) => dir === "" || path.startsWith(`${dir}/`);
	const hero: Bucket = { kind: "hero", name: "hero", prefix: "root(hero):", rank: 0 };
	const rootBucket = (root: (typeof roots)[number]): Bucket => {
		const named = find(root.id)?.fm.name;
		const name = named === undefined || named === null || String(named) === "" ? basename(root.dir) : String(named);
		return { kind: "root", name, prefix: `root(${name}):`, rank: root.at };
	};
	const others = roots.filter((root) => root.id !== primary);
	const primaryRoot = roots.find((root) => root.id === primary);

	return (path: string): Bucket => {
		const name = posix.basename(path);
		if (INSTRUCTION_FILES.some((file) => (file.includes("/") ? path === file || path.endsWith(`/${file}`) : name === file))) return { kind: "agents", name: "agents", prefix: "agents:", rank: 0 };
		const declared = capeBuckets.find((each) => each.file === name);
		if (declared) return { kind: "cape", name: declared.bucket, prefix: `${declared.bucket}:`, rank: capeBuckets.findIndex((each) => each.bucket === declared.bucket) };
		const match = QUID_DOC.exec(path);
		const id = match && paths.get(match[2]!) === path ? match[2]! : undefined;
		if (id) {
			const feat = featOf(id);
			if (feat !== undefined) return { kind: "feat", name: feat, prefix: `feat(${feat}):`, rank: 0 };
			const linked = others.find((root) => reachOf(root.id).has(id));
			if (linked) return rootBucket(linked);
			if (primary && reachOf(primary).has(id)) return hero;
		}
		const holder = others.filter((root) => under(root.rel, path)).sort((a, b) => b.rel.length - a.rel.length || a.at - b.at)[0];
		if (holder) return rootBucket(holder);
		if (path.startsWith(".nosedive/") || REPO_DOCS.test(path) || (primaryRoot && under(primaryRoot.rel, path))) return hero;
		return { kind: "misc", name: "misc", prefix: "misc:", rank: 0 };
	};
}

/** A bucket as refusals name it: its prefix without the colon, `root(hero)`, `misc`. */
export const bucketLabel = (bucket: Bucket) => bucket.prefix.slice(0, -1);

/**
 * Distinct buckets, given in the order they first appeared, in the order a compacted branch writes them: root(hero), each root in
 * `roots:` order, each feat as it first appeared, cape buckets in worn-cape order, agents, misc.
 */
export function orderBuckets(buckets: Bucket[]): Bucket[] {
	const unique = buckets.filter((bucket, at) => buckets.findIndex((other) => other.prefix === bucket.prefix) === at);
	return unique
		.map((bucket, at) => ({ bucket, at }))
		.sort((a, b) => KIND_ORDER.indexOf(a.bucket.kind) - KIND_ORDER.indexOf(b.bucket.kind) || a.bucket.rank - b.bucket.rank || a.at - b.at)
		.map(({ bucket }) => bucket);
}

/** Blob texts by object id, read once per process: a branch's commits share most of their docs. */
const blobs = new Map<string, string>();

function git(repoDir: string, args: string[], input?: string): string {
	const result = spawnSync("git", ["--no-replace-objects", ...args], { cwd: repoDir, encoding: "utf8", input, maxBuffer: 1 << 30 });
	if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr?.trim() || result.error?.message || "failed"}`);
	return result.stdout;
}

/** Reads the blobs not read yet in one `git cat-file --batch`. */
function readBlobs(repoDir: string, ids: string[]): void {
	const wanted = [...new Set(ids)].filter((id) => !blobs.has(id));
	if (wanted.length === 0) return;
	const result = spawnSync("git", ["--no-replace-objects", "cat-file", "--batch"], { cwd: repoDir, input: `${wanted.join("\n")}\n`, maxBuffer: 1 << 30 });
	if (result.status !== 0) throw new Error(`git cat-file --batch: ${result.stderr?.toString().trim() || result.error?.message || "failed"}`);
	const out = result.stdout;
	for (let at = 0; at < out.length; ) {
		const end = out.indexOf(10, at);
		if (end < 0) break;
		const [id, type, size] = out.toString("utf8", at, end).split(" ");
		if (type === "missing" || size === undefined) {
			at = end + 1;
			continue;
		}
		const length = Number(size);
		blobs.set(id!, out.toString("utf8", end + 1, end + 1 + length));
		at = end + 1 + length + 1;
	}
}

/** The repo's files as `commit` holds them; its config and kb docs are read up front, in one batch. */
export function treeAt(repoDir: string, commit: string): TreeView {
	const entries = new Map<string, string>();
	for (const entry of git(repoDir, ["ls-tree", "-r", "-z", "--full-tree", commit]).split("\0")) {
		const tab = entry.indexOf("\t");
		if (tab < 0) continue;
		const [, type, id] = entry.slice(0, tab).split(" ");
		if (type === "blob") entries.set(entry.slice(tab + 1), id!);
	}
	readBlobs(repoDir, [...entries].filter(([path]) => path === ".nosedive/config.yaml" || QUID_DOC.test(path)).map(([, id]) => id));
	return {
		dir: repoDir,
		files: [...entries.keys()],
		read(path) {
			const id = entries.get(path);
			if (id === undefined) return undefined;
			readBlobs(repoDir, [id]);
			return blobs.get(id);
		},
	};
}

const classifiers = new Map<string, (path: string) => Bucket>();

/** The classifier of a commit's tree, made once per commit and cape buckets. */
function classifierAt(repoDir: string, commit: string, capeBuckets: CapeBucket[]): (path: string) => Bucket {
	const key = `${repoDir}\0${commit}\0${JSON.stringify(capeBuckets)}`;
	let classify = classifiers.get(key);
	if (!classify) {
		classify = i01a2a44ffa2c7020a9829f82294db460(treeAt(repoDir, commit), capeBuckets);
		classifiers.set(key, classify);
	}
	return classify;
}

/**
 * The files one commit touches, each in its bucket, against its first parent (a root commit against nothing). A rename is a deletion and
 * an addition; a deleted file is classified in the parent's tree, by its chain there.
 */
export function commitBuckets(repoDir: string, commit: string, capeBuckets: CapeBucket[] = []): CommitBuckets {
	const [sha, short, parents, subject] = git(repoDir, ["log", "-1", "--no-show-signature", "--format=%H%x00%h%x00%P%x00%s", commit]).replace(/\n$/, "").split("\0") as [string, string, string, string];
	const parent = parents.split(" ").filter(Boolean)[0];
	const diff = git(repoDir, ["diff-tree", "-r", "-z", "--no-commit-id", "--no-renames", "--name-status", ...(parent ? [parent, sha] : ["--root", sha])]).split("\0");
	const files: CommitBuckets["files"] = [];
	for (let at = 0; at + 1 < diff.length; at += 2) {
		const status = diff[at]!;
		const path = diff[at + 1]!;
		if (!status) break;
		const tree = status.startsWith("D") && parent ? parent : sha;
		files.push({ path, bucket: classifierAt(repoDir, tree, capeBuckets)(path) });
	}
	return { sha, short, subject, files };
}
