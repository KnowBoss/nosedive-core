// describe-cape-source
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { i01a1335487e477549d84a6fc2c901bf6 as describeCapeSource, dropWhenOf, dropWhenSlips, namedExports, schemaDigest, usageDescription } from "./i01a1335487e477549d84a6fc2c901bf6.ts";
// @ts-expect-error the shared loader is plain JavaScript
import { repoDir } from "../scripts/source-cape.mjs";
import { i01a133548178739398941123114401ad as usageId } from "./i01a133548178739398941123114401ad.ts";
import { CANONICAL, git, gitRepo, ok, run, tempDir } from "../test/harness.ts";

const CRUD = "01a13354-7dea-7604-b903-b94a5aca2b83";
const OTHER = "01a13354-7f5f-7c45-a3fb-2ac0e3a7678e";

test("describes this repo's actions, skipping docs of other kinds", () => {
	const { docs, entries } = describeCapeSource(repoDir);
	const crud = docs[CRUD]!;
	assert.equal(crud.name, "crud");
	assert.deepEqual({ ...crud.usages[0]!, description: undefined }, { id: "5d22a1166ca0519c8dcb58f8989f3ac0", text: "crud", description: undefined });
	assert.equal(crud.usages[0]!.description?.summary, "Lists the kinds a doc can be minted as.", "read from the usage file's block");
	assert.equal(crud.top, true, "its parent is the backlog root, which is no action");
	assert.match(crud.body, /^# Crud\n/);
	assert.equal(docs["01a13354-7d34-72f3-ad11-9c44b4d5de6e"], undefined);
	assert.deepEqual(
		entries.find((entry) => entry.id === CRUD),
		{ id: CRUD, name: "i01a133547dea7604b903b94a5aca2b83", file: join(repoDir, "src", "i01a133547dea7604b903b94a5aca2b83.ts") },
	);
});

test("an action under another action is not top-level", () => {
	const dir = tempDir("describe-nested");
	mkdirSync(join(dir, "kb"));
	const parent = "01a1335b-f253-7b80-ab64-d2f9a03c9634";
	const child = "01a1335b-f30a-7dd2-a1d4-b675fd419238";
	writeFileSync(join(dir, "kb", `${parent}.md`), `---\nkind: action\nid: ${parent}\nname: tool\n${CANONICAL}---\n`);
	writeFileSync(
		join(dir, "kb", `${child}.md`),
		`---\nkind: action\nid: ${child}\nname: sub.tool\n${CANONICAL}links:\n  - kb/${parent}.md:\n      rel: parent.feat\n---\n`,
	);
	const { docs } = describeCapeSource(dir);
	assert.deepEqual([docs[parent]!.top, docs[child]!.top], [true, false]);
});

test("reads the kb its config names, and only code and kind docs whole", () => {
	const dir = tempDir("describe-configured-kb");
	mkdirSync(join(dir, ".nosedive"));
	mkdirSync(join(dir, "notes"));
	writeFileSync(join(dir, ".nosedive", "config.yaml"), "roots:\n  - notes/01a180ad-db95-70d2-b34d-add0b8f7ed41.md\n");
	writeFileSync(join(dir, "notes", `${OTHER}.md`), `---\nkind: action\nid: ${OTHER}\nname: scaf\nmeta:\n  usages:\n    - scaf\n${CANONICAL}---\n`);
	writeFileSync(join(dir, "notes", "memo.md"), "---\nkind: memo\nid: m\n---\n\nkind: action\n");
	const { docs, entries } = describeCapeSource(dir);
	assert.deepEqual(Object.keys(docs), [OTHER]);
	assert.equal(entries[0]!.file, join(dir, "src", "i01a133547f5f7c45a3fb2ac0e3a7678e.ts"));
});

test("reads the kinds a repo keeps in .nosedive/kinds/ as well as its kb's", () => {
	const dir = tempDir("describe-kinds-dir");
	mkdirSync(join(dir, ".nosedive", "kinds"), { recursive: true });
	mkdirSync(join(dir, "kb"));
	writeFileSync(join(dir, ".nosedive", "kinds", "01a175e2-0000-7000-8000-000000000001.md"), "---\nkind: kind\nid: 01a175e2-0000-7000-8000-000000000001\nname: idea\nmeta:\n  next:\n    - open.spec\n---\n");
	writeFileSync(join(dir, "kb", "01a175e2-0000-7000-8000-000000000002.md"), `---\nkind: kind\nid: 01a175e2-0000-7000-8000-000000000002\nname: goal\n${CANONICAL}---\n`);
	const { kinds } = describeCapeSource(dir);
	assert.deepEqual(Object.keys(kinds).sort(), ["goal", "idea"]);
	assert.deepEqual((kinds.idea as { next?: string[] }).next, ["open.spec"]);
});

test("records a kind doc's Drop when section whole, read from a legacy Done when too, and nothing for a doc without one", () => {
	const dir = tempDir("describe-done-when");
	mkdirSync(join(dir, ".nosedive", "kinds"), { recursive: true });
	mkdirSync(join(dir, "kb"));
	writeFileSync(join(dir, ".nosedive", "kinds", "01a175e2-0000-7000-8000-000000000001.md"), "---\nkind: kind\nid: 01a175e2-0000-7000-8000-000000000001\nname: idea\n---\n\n# Idea\n\n## Done when\n\n  It is built or let go.\nMore on that.\n\n## Later\n\nnot this\n");
	writeFileSync(join(dir, ".nosedive", "kinds", "01a175e2-0000-7000-8000-000000000002.md"), "---\nkind: kind\nid: 01a175e2-0000-7000-8000-000000000002\nname: goal\n---\n\n# Goal\n\n### Done when\n\nnot a section of its own\n");
	const { kinds } = describeCapeSource(dir);
	assert.equal((kinds.idea as { dropWhen?: string }).dropWhen, "It is built or let go.\nMore on that.", "for crud --drop to quote, up to the next heading");
	assert.equal("dropWhen" in (kinds.goal as object), false);
});

test("reads a Done when heading in any case, and records an empty section as empty, not as none", () => {
	assert.equal(dropWhenOf("# Idea\n\n## Done When\n\nIt ships.\n"), "It ships.");
	assert.equal(dropWhenOf("# Idea\n\n## Drop when\n\nIt ships.\n\n## Done when\n\nOld.\n"), "It ships.", "Drop when first");
	assert.equal(dropWhenOf("# Idea\n\n## done when\n\n## Later\n\nnot this\n"), "");
	assert.equal(dropWhenOf("# Idea\n\n## Done when\n"), "");
	assert.equal(dropWhenOf("# Idea\n\n### Done when\n\nIt ships.\n"), undefined);
	assert.equal(dropWhenOf("# Idea\n\n## Done when:\n\nIt ships.\n"), undefined);
});

test("names a heading that looks like Done when but is not read as one, and an empty section", () => {
	assert.deepEqual(dropWhenSlips("# Idea\n\n## Done when\n\nIt ships.\n"), []);
	assert.deepEqual(dropWhenSlips("# Idea\n\nNo section, so durable.\n"), []);
	assert.deepEqual(dropWhenSlips("# Idea\n\n### Done when\n\nIt ships.\n"), ['its heading "### Done when" is not read as a Drop when section, which is `## Drop when`']);
	assert.deepEqual(dropWhenSlips("# Idea\n\n##Drop when\n\nIt ships.\n"), ['its heading "##Drop when" is not read as a Drop when section, which is `## Drop when`']);
	assert.deepEqual(dropWhenSlips("# Idea\n\n## Drop when\n"), ["its Drop when section is empty: say how a doc of it is dropped"]);
});

test("counts a doc as an action only when its kind is core's: a canonical scope says so, and a repo's own kind of that name is another", async () => {
	const dir = gitRepo("describe-identity");
	ok(await run(["seed"], dir));
	const own = "01a18e62-0000-7000-8000-0000000000f1";
	const canonical = "01a18e62-0000-7000-8000-0000000000f2";
	const kb = join(dir, "kb");
	writeFileSync(join(kb, `${own}.md`), `---\nkind: action\nid: ${own}\nname: own\nmeta:\n  usages:\n    - own\n---\n`);
	writeFileSync(join(kb, `${canonical}.md`), `---\nkind: action\nid: ${canonical}\nname: canon\nmeta:\n  usages:\n    - canon\n${CANONICAL}---\n`);
	assert.deepEqual(Object.keys(describeCapeSource(dir).docs), [canonical]);
});

test("records each kind's version, the last commit that changed its schema and not its prose, when asked", async () => {
	const dir = gitRepo("describe-version");
	ok(await run(["seed"], dir));
	ok(await run(["crud", "core:kind", "An", "idea", "--name", "idea", "--meta", "-"], dir, "schema:\n  type: object\n  additionalProperties: true\n"));
	git(["commit", "--amend", "-qm", "feat(idea): define schema"], dir);
	const versionOfIdea = () => (describeCapeSource(dir, false, true).kinds.idea as { version?: string }).version;
	const created = git(["rev-parse", "HEAD"], dir);
	assert.equal(versionOfIdea(), created);
	assert.equal((describeCapeSource(dir).kinds.idea as { version?: string }).version, undefined, "not unless asked");
	const published = () => (describeCapeSource(dir, false, true).kinds.idea as { published?: boolean }).published;
	assert.equal(published(), false, "no origin holds it");
	const origin = tempDir("describe-version-origin");
	git(["init", "-q", "--bare", "-b", "main"], origin);
	git(["remote", "add", "origin", origin], dir);
	git(["push", "-q", "origin", "main"], dir);
	assert.equal(published(), true, "recorded with it, whether it is on the trunk");
	const id = (describeCapeSource(dir).kinds.idea as { id: string }).id;
	ok(await run(["crud", id, "--body", "-"], dir, "Prose.\n"));
	ok(await run(["crud", id, "--gist", "Another gist"], dir));
	assert.equal(versionOfIdea(), created, "prose and gists are not the schema");
	ok(await run(["crud", id, "--meta", "-"], dir, "schema:\n  additionalProperties: false\n"));
	assert.equal(versionOfIdea(), git(["rev-parse", "HEAD"], dir));
	const file = join(dir, ".nosedive", "kinds", `${id}.md`);
	writeFileSync(file, readFileSync(file, "utf8").replace("additionalProperties: false", "additionalProperties: true"));
	assert.equal(versionOfIdea(), undefined, "a schema that is not committed has no version");
});

test("a schema's digest is 12 hex characters, the same for the same schema whatever the order of its keys", () => {
	const one = { type: "object", properties: { a: { type: "string" }, b: { enum: [1, 2] } }, required: ["a"] };
	const two = { required: ["a"], properties: { b: { enum: [1, 2] }, a: { type: "string" } }, type: "object" };
	assert.match(schemaDigest(one), /^[0-9a-f]{12}$/);
	assert.equal(schemaDigest(one), schemaDigest(two));
	assert.notEqual(schemaDigest(one), schemaDigest({ ...one, required: [] }));
	assert.notEqual(schemaDigest({ enum: [1, 2] }), schemaDigest({ enum: [2, 1] }), "an array's order is part of it");
	assert.equal(schemaDigest(undefined), schemaDigest(null), "a kind with no schema has one digest");
});

test("lists what each source file exports besides its default function", () => {
	const dir = tempDir("describe-named");
	mkdirSync(join(dir, "src"));
	const hex = "i01a1335487e477549d84a6fc2c901bf6";
	writeFileSync(join(dir, "src", `${hex}.ts`), `export type Shape = string;\nexport const LIMIT = 1;\nexport async function later() {}\nexport function ${hex}() {}\n`);
	writeFileSync(join(dir, "src", `${hex}.test.ts`), "export const hidden = 1;\n");
	writeFileSync(join(dir, "src", "plain.ts"), "const unexported = 1;\n");
	assert.deepEqual(namedExports(dir), [{ file: `${hex}.ts`, values: ["LIMIT", "later"], types: ["Shape"] }]);
	assert.ok(namedExports(repoDir).some((each) => each.values.includes("assertPublished") || each.values.includes("pinOf")));
});

test("records the digest of each kind's schema, with or without versions", async () => {
	const dir = gitRepo("describe-digest");
	ok(await run(["seed"], dir));
	ok(await run(["crud", "core:kind", "An", "idea", "--name", "idea", "--meta", "-"], dir, "schema:\n  type: object\n  additionalProperties: true\n"));
	const digest = schemaDigest({ type: "object", additionalProperties: true });
	assert.equal((describeCapeSource(dir).kinds.idea as { digest?: string }).digest, digest);
	assert.equal((describeCapeSource(dir, false, true).kinds.idea as { digest?: string }).digest, digest);
});

const FEAT = "01a1336b-c0b8-7cde-b7c6-285196062297";

test("reads a usage's description from the jsdoc block of its default export: summary, body, params, returns and @nosedive- attributes", () => {
	const source = [
		'import type { Ctx } from "nosedive-core";',
		"",
		"/**",
		" * Greets someone.",
		" *",
		" * Says hello to who it is given,",
		" * and nothing else.",
		" *",
		" * A second paragraph.",
		" *",
		" * @param who Who to greet,",
		" *   by name.",
		" * @param {Ctx} ctx - Where it prints.",
		" * @returns Nothing.",
		" * @see somewhere",
		` * @nosedive-feat ${FEAT}`,
		" * @nosedive-since 2026",
		" * @nosedive-since 2027",
		" */",
		"export async function ia1(who: string, ctx: Ctx): Promise<void> {}",
		"",
	].join("\n");
	assert.deepEqual(usageDescription(source, "ia1"), {
		summary: "Greets someone.",
		body: "Says hello to who it is given,\nand nothing else.\n\nA second paragraph.",
		params: [
			{ name: "who", text: "Who to greet, by name." },
			{ name: "ctx", text: "Where it prints." },
		],
		returns: "Nothing.",
		attributes: [
			{ key: "feat", value: FEAT },
			{ key: "since", value: "2026" },
			{ key: "since", value: "2027" },
		],
	});
});

test("reads a block tolerantly: any export form, one line, CRLF, tags alone, and the summary alone", () => {
	assert.deepEqual(usageDescription("/** Just this. */\nexport default function () {}\n", "ia1"), { summary: "Just this." });
	assert.deepEqual(usageDescription("/**\n * Async.\n */\nexport default async function ia1() {}\n", "ia1"), { summary: "Async." });
	assert.deepEqual(usageDescription("/**\r\n * Windows.\r\n *\r\n * @returns Nothing.\r\n */\r\nexport function ia1() {}\r\n", "ia1"), { summary: "Windows.", returns: "Nothing." });
	assert.deepEqual(usageDescription("/**\n * @nosedive-feat q\n */\nexport function ia1() {}\n", "ia1"), { summary: "", attributes: [{ key: "feat", value: "q" }] });
	assert.deepEqual(usageDescription("/**\n *\n * \n */\nexport function ia1() {}\n", "ia1"), undefined, "an empty block says nothing");
});

test("reads no description when the block is not the one directly above the default export", () => {
	assert.equal(usageDescription("export function ia1() {}\n", "ia1"), undefined, "no block");
	assert.equal(usageDescription("/** Of the helper. */\nfunction help() {}\n\nexport function ia1() {}\n", "ia1"), undefined, "a block above another function");
	assert.equal(usageDescription("/* Not jsdoc. */\nexport function ia1() {}\n", "ia1"), undefined, "a plain comment");
	assert.equal(usageDescription("/** Of the other. */\nexport function ia2() {}\n", "ia1"), undefined, "another function's block");
	assert.equal(usageDescription("/** A. */\n/* B. */\nexport function ia1() {}\n", "ia1"), undefined, "a block of another kind between");
});

test("a usage carries the description its file gives it, and has none when the file has none or is missing", () => {
	const dir = tempDir("describe-usage-block");
	mkdirSync(join(dir, "kb"));
	mkdirSync(join(dir, "src"));
	const action = "01a1335b-f253-7b80-ab64-d2f9a03c9634";
	writeFileSync(join(dir, "kb", `${action}.md`), `---\nkind: action\nid: ${action}\nname: tool\nmeta:\n  usages:\n    - tool one\n    - tool two\n    - tool three\n${CANONICAL}---\n`);
	const [one, two, three] = ["tool one", "tool two", "tool three"].map((text) => usageId(text, action));
	writeFileSync(join(dir, "src", `i${one}.ts`), `/**\n * Does one.\n * @nosedive-feat ${FEAT}\n */\nexport async function i${one}() {}\n`);
	writeFileSync(join(dir, "src", `i${two}.ts`), `export async function i${two}() {}\n`);
	const usages = describeCapeSource(dir).docs[action]!.usages;
	assert.deepEqual(usages[0], { id: one, text: "tool one", description: { summary: "Does one.", attributes: [{ key: "feat", value: FEAT }] } });
	assert.deepEqual(usages[1], { id: two, text: "tool two" });
	assert.deepEqual(usages[2], { id: three, text: "tool three" }, "its file is not written yet");
});

test("this repo's usage impls carry blocks: crud, seed, mint, next, dock and its gates", () => {
	const { docs } = describeCapeSource(repoDir);
	for (const doc of Object.values(docs)) {
		if (doc.kind !== "action" || doc.name === "pass") continue;
		for (const usage of doc.usages) assert.ok(usage.description?.summary, `${usage.text} has a block with a summary`);
	}
});
