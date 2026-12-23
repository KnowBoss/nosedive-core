// commit-buckets
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { git, gitRepo } from "../test/harness.ts";
import { i01a1335480c776ba8945020d0af333eb as mintUuid } from "./i01a1335480c776ba8945020d0af333eb.ts";
import { i01a2a44ffa2c7020a9829f82294db460 as classifier, bucketLabel, commitBuckets, orderBuckets, treeAt, type Bucket } from "./i01a2a44ffa2c7020a9829f82294db460.ts";

/** A kb doc's text: its kind, its name when it has one, and its links as [target id, rel]. */
function doc(id: string, name: string | undefined, links: [string, string][] = [], kind = "memo"): string {
	const linked = links.length ? `links:\n${links.map(([target, rel]) => `  - kb/${target}.md:\n      rel: ${rel}\n`).join("")}` : "";
	return `---\nkind: ${kind}\nid: ${id}\n${name ? `name: ${name}\n` : ""}${linked}---\n\n# ${name ?? id}\n`;
}

function write(dir: string, files: Record<string, string>): void {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(dir, dirname(path)), { recursive: true });
		writeFileSync(join(dir, path), text);
	}
}

/** A hero with its primary root in kb/ and a second root, effort-one, in efforts/one/, each with feats and docs of every kind of place. */
function hero() {
	const [H, F1, G, G2, U, N, O, E, F2, E2, E3, F3, G3, C1, C2, K] = Array.from({ length: 16 }, () => mintUuid());
	const ids = { H, F1, G, G2, U, N, O, E, F2, E2, E3, F3, G3, C1, C2, K };
	const config = `id: ${H}\nroots:\n  - kb/${H}.md\n  - efforts/one/${E}.md\n`;
	const files: Record<string, string> = {
		".nosedive/config.yaml": config,
		[`.nosedive/kinds/${K}.md`]: doc(K!, "thing", [], "kind"),
		[`kb/${H}.md`]: doc(H!, "main", [[F1!, "feats.feat"], [N!, "needs"], [F3!, "feats.feat"]], "hero"),
		[`kb/${F1}.md`]: doc(F1!, "alpha", [[H!, "parent.feat"], [G!, "closed.spec"]]),
		[`kb/${G}.md`]: doc(G!, "goal-g", [[F1!, "parent.goal"]]),
		[`kb/${G2}.md`]: doc(G2!, "under-goal", [[G!, "parent.feat"]]),
		[`kb/${U}.md`]: doc(U!, "lonely"),
		[`kb/${N}.md`]: doc(N!, "needed"),
		[`kb/${O}.md`]: doc(O!, "theirs"),
		[`kb/${F3}.md`]: doc(F3!, undefined, [[H!, "parent.feat"]]),
		[`kb/${G3}.md`]: doc(G3!, "under-nameless", [[F3!, "parent.feat"]]),
		[`kb/${C1}.md`]: doc(C1!, "loop-a", [[C2!, "parent.x"]]),
		[`kb/${C2}.md`]: doc(C2!, "loop-b", [[C1!, "parent.x"]]),
		[`efforts/one/${E}.md`]: doc(E!, "effort-one", [[F2!, "goals.feat"], [O!, "needs"], [E2!, "needs"]], "base"),
		[`efforts/one/${F2}.md`]: doc(F2!, "beta", [[E!, "parent.feat"]]),
		[`efforts/one/${E2}.md`]: doc(E2!, "linked-in-effort"),
		[`efforts/one/${E3}.md`]: doc(E3!, "filed-in-effort"),
		"efforts/one/notes.txt": "notes\n",
		"efforts/one/NOTES.md": "# notes\n",
		"efforts/one/CLAUDE.md": "# agent\n",
		"AGENTS.md": "# agents\n",
		"sub/GEMINI.md": "# agents\n",
		".github/copilot-instructions.md": "# agents\n",
		"README.md": "# readme\n",
		"CONTRIBUTING.md": "# contributing\n",
		"LICENSE": "MIT\n",
		".gitignore": "node_modules\n",
		".gitattributes": "* text=auto\n",
		"docs/README.md": "# nested readme\n",
		"scripts/x.sh": "echo x\n",
	};
	const dir = gitRepo("commit-buckets");
	write(dir, files);
	git(["add", "-A"], dir);
	git(["commit", "-qm", "a hero"], dir);
	return { dir, ids, files };
}

const label = (bucket: Bucket) => bucketLabel(bucket);

test("puts every file in one bucket: agents, a cape's file name, a feat by its parent chain, a root by links or folder, the hero, misc", () => {
	const { dir, ids } = hero();
	const classify = classifier(treeAt(dir, "HEAD"), [{ file: "NOTES.md", bucket: "notes", cape: "test-cape" }]);
	const expected: Record<string, string> = {
		"AGENTS.md": "agents",
		"sub/GEMINI.md": "agents",
		".github/copilot-instructions.md": "agents",
		"efforts/one/CLAUDE.md": "agents",
		"efforts/one/NOTES.md": "notes",
		[`kb/${ids.F1}.md`]: "feat(alpha)",
		[`kb/${ids.G}.md`]: "feat(alpha)",
		[`kb/${ids.G2}.md`]: "feat(alpha)",
		[`efforts/one/${ids.F2}.md`]: "feat(beta)",
		[`efforts/one/${ids.E}.md`]: "root(effort-one)",
		[`efforts/one/${ids.E2}.md`]: "root(effort-one)",
		[`efforts/one/${ids.E3}.md`]: "root(effort-one)",
		[`kb/${ids.O}.md`]: "root(effort-one)",
		"efforts/one/notes.txt": "root(effort-one)",
		[`kb/${ids.H}.md`]: "root(hero)",
		[`kb/${ids.N}.md`]: "root(hero)",
		[`kb/${ids.U}.md`]: "root(hero)",
		[`kb/${ids.F3}.md`]: "root(hero)",
		[`kb/${ids.G3}.md`]: "root(hero)",
		[`kb/${ids.C1}.md`]: "root(hero)",
		[`.nosedive/kinds/${ids.K}.md`]: "root(hero)",
		".nosedive/config.yaml": "root(hero)",
		"README.md": "root(hero)",
		"CONTRIBUTING.md": "root(hero)",
		"LICENSE": "root(hero)",
		".gitignore": "root(hero)",
		".gitattributes": "root(hero)",
		"docs/README.md": "misc",
		"scripts/x.sh": "misc",
		"site/index.html": "misc",
	};
	assert.deepEqual(Object.fromEntries(Object.keys(expected).map((path) => [path, label(classify(path))])), expected);
});

test("takes the first bucket in precedence order: file names, then feat, then root, then hero", () => {
	const { dir, ids } = hero();
	const tree = treeAt(dir, "HEAD");
	// An agent instruction file stays agents though a cape declares its name; the first cape to declare a name has it.
	const classify = classifier(tree, [
		{ file: "AGENTS.md", bucket: "mine", cape: "test-cape" },
		{ file: "NOTES.md", bucket: "notes", cape: "test-cape" },
		{ file: "NOTES.md", bucket: "other", cape: "second-cape" },
	]);
	assert.equal(label(classify("AGENTS.md")), "agents");
	assert.equal(label(classify("efforts/one/NOTES.md")), "notes", "a cape's file name over the root's folder");
	assert.equal(label(classify("kb/NOTES.md")), "notes", "and over the hero's folder");
	assert.equal(label(classify(`efforts/one/${ids.F2}.md`)), "feat(beta)", "a feat filed under a root's folder is the feat's");
	assert.equal(label(classify(`kb/${ids.O}.md`)), "root(effort-one)", "a doc of the hero's folder another root links is that root's");
	// Without the cape's declaration its file falls to the folder that holds it.
	assert.equal(label(classifier(tree)("efforts/one/NOTES.md")), "root(effort-one)");
});

test("reads roots and links at the commit given, and classifies a deleted doc by its chain in the parent's tree", () => {
	const { dir, ids, files } = hero();
	const first = git(["rev-parse", "HEAD"], dir);
	rmSync(join(dir, "kb", `${ids.G2}.md`));
	git(["mv", `efforts/one/${ids.E3}.md`, `kb/${ids.E3}.md`], dir);
	writeFileSync(join(dir, "scripts", "x.sh"), "echo y\n");
	git(["add", "-A"], dir);
	git(["commit", "-qm", "moves"], dir);
	const moved = commitBuckets(dir, "HEAD");
	assert.equal(moved.subject, "moves");
	assert.deepEqual(moved.files.map((file) => [file.path, label(file.bucket)]), [
		[`efforts/one/${ids.E3}.md`, "root(effort-one)"],
		[`kb/${ids.E3}.md`, "root(hero)"],
		[`kb/${ids.G2}.md`, "feat(alpha)"],
		["scripts/x.sh", "misc"],
	].sort(([a], [b]) => (a! < b! ? -1 : 1)));
	// Drop the second root: its docs are no root's any more, at that commit only.
	writeFileSync(join(dir, ".nosedive", "config.yaml"), `id: ${ids.H}\nroots:\n  - kb/${ids.H}.md\n`);
	git(["commit", "-qam", "one root"], dir);
	assert.equal(label(classifier(treeAt(dir, "HEAD"))(`efforts/one/${ids.E2}.md`)), "misc");
	assert.equal(label(classifier(treeAt(dir, first))(`efforts/one/${ids.E2}.md`)), "root(effort-one)");
	assert.deepEqual(commitBuckets(dir, first).files.length, Object.keys(files).length, "a root commit is classified against nothing");
});

test("orders buckets as a compacted branch writes them: hero, roots in roots: order, feats as first seen, capes in worn order, agents, misc", () => {
	const bucket = (kind: Bucket["kind"], name: string, prefix: string, rank = 0): Bucket => ({ kind, name, prefix, rank });
	const given = [
		bucket("misc", "misc", "misc:"),
		bucket("feat", "beta", "feat(beta):"),
		bucket("agents", "agents", "agents:"),
		bucket("cape", "second", "second:", 1),
		bucket("root", "two", "root(two):", 2),
		bucket("cape", "notes", "notes:", 0),
		bucket("feat", "alpha", "feat(alpha):"),
		bucket("root", "one", "root(one):", 1),
		bucket("feat", "beta", "feat(beta):"),
		bucket("hero", "hero", "root(hero):"),
	];
	assert.deepEqual(orderBuckets(given).map(label), ["root(hero)", "root(one)", "root(two)", "feat(beta)", "feat(alpha)", "notes", "second", "agents", "misc"]);
});

test("a repo with no config has no roots: its files are agents, cape names, repo docs and misc", () => {
	const dir = gitRepo("commit-buckets-bare");
	write(dir, { "README.md": "# r\n", "AGENTS.md": "# a\n", "src/x.ts": "x\n" });
	git(["add", "-A"], dir);
	git(["commit", "-qm", "bare"], dir);
	const classify = classifier(treeAt(dir, "HEAD"));
	assert.deepEqual(["README.md", "AGENTS.md", "src/x.ts"].map((path) => label(classify(path))), ["root(hero)", "agents", "misc"]);
});
