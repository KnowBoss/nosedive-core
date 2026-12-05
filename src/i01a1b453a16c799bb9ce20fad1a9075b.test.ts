// crud-gates
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { i01a133548178739398941123114401ad as usageId } from "./i01a133548178739398941123114401ad.ts";
import { i01a1336cb234701bb0338faf5183960c as codeSection } from "./i01a1336cb234701bb0338faf5183960c.ts";
import { changed, HookGateError, runHookGates } from "./i01a1b453a16c799bb9ce20fad1a9075b.ts";
import { i01a14ab1d36771eea2bc6f13bdeb0526 as editKbDocs } from "./i01a14ab1d36771eea2bc6f13bdeb0526.ts";
import type { Cape, Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { CANONICAL, git, gitRepo, ok, registerRepo, run, setCapes, tempBridge } from "../test/harness.ts";
// @ts-expect-error the shared loader is plain JavaScript
import { sourceCape } from "../scripts/source-cape.mjs";

const ROOT = "01a1b455-0000-7000-8000-000000000001";
const NOTE = "01a1b455-0000-7000-8000-000000000002";
const BEFORE = "01a1b455-0000-7000-8000-000000000003";
const AFTER = "01a1b455-0000-7000-8000-000000000004";

/** A cape declaring the kind note, which links two crud gates: one refuses, one shapes. */
function noteCapeRepo(): string {
	const dir = gitRepo("note-cape");
	const gate = (id: string, name: string, text: string, code: string) => {
		const hex = id.replace(/-/g, "");
		const usage = { id: usageId(text, id), text };
		const doc = { kind: "action" as const, name, gist: name, usages: [usage], top: true, text: "", body: "" };
		return {
			[`kb/${id}.md`]: `---\nkind: action\nid: ${id}\nname: ${name}\ngist: "${name}"\nmeta:\n  usages:\n    - ${text}\n${CANONICAL}---\n${codeSection(`\n# ${name}\n`, doc, `i${hex}`)}`,
			[`src/i${hex}.ts`]: `import { i${usage.id} } from "./i${usage.id}.ts";\n\nexport function i${hex}(call: any) {\n\tif (call.usage === "u${usage.id}") return i${usage.id}(call.gate);\n}\n`,
			[`src/i${usage.id}.ts`]: `export function i${usage.id}(ctx: any) {\n${code}\n}\n`,
			// A crud gate has tests of its own, as any behaviour does.
			[`src/i${usage.id}.test.ts`]: `import { test } from "node:test";\n\ntest("${name}", () => {});\n`,
		};
	};
	const files: Record<string, string> = {
		".nosedive/config.yaml": `roots:\n  - kb/${ROOT}.md\n`,
		[`kb/${ROOT}.md`]: `---\nkind: cape\nid: ${ROOT}\nname: note-cape\n${CANONICAL}---\n`,
		[`.nosedive/kinds/${NOTE}.md`]: `---\nkind: kind\nid: ${NOTE}\nname: note\ngist: "A note"\nmeta:\n  schema:\n    type: object\nlinks:\n  - kb/${BEFORE}.md:\n      rel: crud.gate\n  - kb/${AFTER}.md:\n      rel: crud.gate\n---\n\n# Note\n\n## Drop when\n\nRead.\n`,
		...gate(BEFORE, "note-refuses", "before crud note", [
			'\tif (!ctx.after && ctx.before.fm.name === "kept") throw new Error("a kept note stays");',
			'\tif (ctx.after?.fm.gist === "refuse") throw new Error("asked to refuse");',
			'\tif (ctx.after?.fm.gist === "write") ctx.crud(ctx.doc.id, "gist", "written before");',
		].join("\n")),
		...gate(AFTER, "note-shapes", "after crud note", [
			'\tif (ctx.after?.fm.gist === "boom") throw new Error("boom");',
			'\tif (!ctx.before) ctx.crud(ctx.doc.id, "section", { heading: "Minted", text: "by the gate" });',
			'\telse if (ctx.before.fm.gist !== ctx.after.fm.gist) ctx.crud(ctx.doc.id, "section", { heading: "Gist was", text: String(ctx.before.fm.gist) });',
		].join("\n")),
	};
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(join(dir, dirname(file)), { recursive: true });
		writeFileSync(join(dir, file), text);
	}
	git(["add", "-A"], dir);
	git(["commit", "-qm", "note cape"], dir);
	return dir;
}

async function noteBridge(label: string): Promise<string> {
	const bridge = await tempBridge(label);
	await registerRepo(bridge, "note-cape", noteCapeRepo());
	setCapes(bridge, ["note-cape"]);
	ok(await run(["seed"], bridge));
	return bridge;
}

const head = (bridge: string) => git(["rev-parse", "HEAD"], bridge);

test("an after gate shapes a doc as it is minted, and on an edit sees it as it was, all in crud's one commit", async () => {
	const bridge = await noteBridge("crud-gates-after");
	const path = ok(await run(["crud", "note-cape:note", "a", "note", "--name", "first"], bridge));
	assert.match(readFileSync(join(bridge, path), "utf8"), /\n## Minted\n\nby the gate\n/);
	assert.equal(git(["status", "--porcelain", "--", path], bridge), "", "minted and shaped in one commit");
	const id = path.replace(/^.*\/|\.md$/g, "");
	const before = head(bridge);
	ok(await run(["crud", id, "--gist", "renamed"], bridge));
	assert.match(readFileSync(join(bridge, path), "utf8"), /^gist: "renamed"$[^]*\n## Gist was\n\na note\n/m);
	assert.equal(git(["rev-list", "--count", `${before}..HEAD`], bridge), "1");
});

test("a before gate refuses an edit or a drop and nothing is written; it cannot edit", async () => {
	const bridge = await noteBridge("crud-gates-before");
	const path = ok(await run(["crud", "note-cape:note", "kept", "--name", "kept"], bridge));
	const id = path.replace(/^.*\/|\.md$/g, "");
	const text = readFileSync(join(bridge, path), "utf8");
	const at = head(bridge);
	const refused = await run(["crud", id, "--gist", "refuse"], bridge);
	assert.match(refused.err, /crud gate note-refuses refused, so nothing was written: asked to refuse/);
	const writing = await run(["crud", id, "--gist", "write"], bridge);
	assert.match(writing.err, /a before gate only refuses/);
	const dropped = await run(["crud", "--drop", id], bridge);
	assert.match(dropped.err, /a kept note stays/);
	assert.equal(readFileSync(join(bridge, path), "utf8"), text);
	assert.equal(head(bridge), at);
});

test("an after gate that fails on a mint takes the minted doc out again", async () => {
	const bridge = await noteBridge("crud-gates-boom");
	const status = git(["status", "--porcelain"], bridge);
	const at = head(bridge);
	const failed = await run(["crud", "note-cape:note", "boom"], bridge);
	assert.match(failed.err, /crud gate note-shapes failed, so nothing was written: boom/);
	assert.equal(git(["status", "--porcelain"], bridge), status);
	assert.equal(head(bridge), at);
});

test("a doc of a kind with no crud gates is minted as before", async () => {
	const bridge = await noteBridge("crud-gates-none");
	const path = ok(await run(["crud", "core:memo", "plain"], bridge));
	assert.ok(existsSync(join(bridge, path)));
	assert.match(git(["log", "-1", "--format=%s"], bridge), /^crud: core:memo$/);
});

test("a crud gate a kind links as <repo id>:kb/<gate>.md is found in its cape, not sought as the repo", async () => {
	const bridge = await tempBridge("crud-gates-repo-keyed");
	const repo = await registerRepo(bridge, "note-cape", noteCapeRepo());
	setCapes(bridge, ["note-cape"]);
	ok(await run(["seed"], bridge));
	const kind = ok(await run(["crud", "core:kind", "a jot", "--name", "jot", "--meta", "-"], bridge, "schema:\n  type: object\n  additionalProperties: true\n"));
	ok(await run(["crud", kind, "--links", "-"], bridge, `${repo}:kb/${AFTER}.md:\n  rel: crud.gate\n`));
	// note-shapes takes only notes, so a jot is minted untouched rather than refused.
	assert.ok(existsSync(join(bridge, ok(await run(["crud", "jot", "a", "jot"], bridge)))));
});

test("changed compares a dotted path of the frontmatter, a missing state having nothing there", () => {
	const doc = (feat?: string) => ({ fm: { meta: feat ? { feat } : {} }, body: "" });
	assert.equal(changed(doc("a"), doc("a"), "meta.feat"), false);
	assert.equal(changed(doc("a"), doc("b"), "meta.feat"), true);
	assert.equal(changed(undefined, doc("a"), "meta.feat"), true);
	assert.equal(changed(undefined, doc(), "meta.feat"), false);
});

const PING = "01a1b456-0000-7000-8000-000000000001";
const JOT = "01a1b456-0000-7000-8000-000000000002";
const KIND_BEFORE = "01a1b456-0000-7000-8000-000000000003";
const KIND_AFTER = "01a1b456-0000-7000-8000-000000000004";
const DOC_BEFORE = "01a1b456-0000-7000-8000-000000000005";
const OTHER = "01a1b456-0000-7000-8000-000000000006";

/** A cape with the kind jot, linking the sect ping's gates: a before and an after of its own, and two more its docs may link. */
function pingCapeRepo(): string {
	const dir = gitRepo("ping-cape");
	const gate = (id: string, name: string, text: string, code: string) => {
		const hex = id.replace(/-/g, "");
		const usage = { id: usageId(text, id), text };
		const doc = { kind: "action" as const, name, gist: name, usages: [usage], top: true, text: "", body: "" };
		return {
			[`kb/${id}.md`]: `---\nkind: action\nid: ${id}\nname: ${name}\ngist: "${name}"\nmeta:\n  usages:\n    - "${text}"\n${CANONICAL}---\n${codeSection(`\n# ${name}\n`, doc, `i${hex}`)}`,
			[`src/i${hex}.ts`]: `import { i${usage.id} } from "./i${usage.id}.ts";\n\nexport function i${hex}(call: any) {\n\tif (call.usage === "u${usage.id}") return i${usage.id}(call.gate);\n}\n`,
			[`src/i${usage.id}.ts`]: `export function i${usage.id}(ctx: any) {\n${code}\n}\n`,
			[`src/i${usage.id}.test.ts`]: `import { test } from "node:test";\n\ntest("${name}", () => {});\n`,
		};
	};
	// Each gate reports itself and what it was given; a doc named by the caller's extra makes it throw.
	const report = (name: string) => [`\tctx.out("${name} " + ctx.when + " " + ctx.doc.fm.name + " " + JSON.stringify(ctx.extra));`, `\tif (ctx.extra === "${name}") throw new Error("${name} says no");`].join("\n");
	const files: Record<string, string> = {
		".nosedive/config.yaml": `roots:\n  - kb/${PING}.md\n`,
		[`kb/${PING}.md`]: `---\nkind: cape\nid: ${PING}\nname: ping-cape\n${CANONICAL}---\n`,
		[`.nosedive/kinds/${JOT}.md`]: `---\nkind: kind\nid: ${JOT}\nname: jot\ngist: "A jot"\nmeta:\n  schema:\n    type: object\nlinks:\n  - kb/${KIND_BEFORE}.md:\n      rel: ping.gate\n  - kb/${KIND_AFTER}.md:\n      rel: ping.gate\n---\n\n# Jot\n\n## Drop when\n\nRead.\n`,
		...gate(KIND_BEFORE, "kind-before", "+before ping jot", report("kind-before")),
		...gate(KIND_AFTER, "kind-after", "+after ping jot", report("kind-after")),
		...gate(DOC_BEFORE, "doc-before", "+before ping jot", report("doc-before")),
		// Linked as ping.gate, but for another sect and kind, so never run for a jot.
		...gate(OTHER, "other-sect", "+before pong jot", report("other-sect")),
	};
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(join(dir, dirname(file)), { recursive: true });
		writeFileSync(join(dir, file), text);
	}
	git(["add", "-A"], dir);
	git(["commit", "-qm", "ping cape"], dir);
	return dir;
}

test("a hook gate of a made-up sect runs at its own when, the kind's before the doc's, each once, in link order, and a throw names the gate", async () => {
	const bridge = await tempBridge("hook-gates");
	const repo = await registerRepo(bridge, "ping-cape", pingCapeRepo());
	setCapes(bridge, ["ping-cape"]);
	ok(await run(["seed"], bridge));
	const path = ok(await run(["crud", "ping-cape:jot", "a", "jot", "--name", "first"], bridge));
	const id = path.replace(/^.*\/|\.md$/g, "");
	// The doc links the gate its kind links again, a gate of its own, and one for another sect.
	ok(await run(["crud", id, "--links", "-"], bridge, `${repo}:kb/${KIND_BEFORE}.md:\n  rel: ping.gate\n${repo}:kb/${DOC_BEFORE}.md:\n  rel: ping.gate\n${repo}:kb/${OTHER}.md:\n  rel: ping.gate\n`));
	const status = git(["status", "--porcelain"], bridge);
	const at = head(bridge);
	const lines: string[] = [];
	const cape: Cape = await sourceCape();
	const ctx: Ctx = { cwd: bridge, capes: [cape], out: (text) => lines.push(text), err: (text) => lines.push(text), stdin: async () => "" };
	const doc = () => editKbDocs(bridge, cape.version, [cape]).doc(id);
	const extra = { reason: "test" };

	await runHookGates("ping", "before", [doc()], ctx, extra);
	assert.deepEqual(lines.splice(0), [`kind-before before first ${JSON.stringify(extra)}`, `doc-before before first ${JSON.stringify(extra)}`]);
	await runHookGates("ping", "after", [doc()], ctx, extra);
	assert.deepEqual(lines.splice(0), [`kind-after after first ${JSON.stringify(extra)}`]);
	// Another sect finds nothing linked for it, and runs nothing.
	await runHookGates("pong", "before", [doc()], ctx, extra);
	assert.deepEqual(lines.splice(0), []);

	// The first gate to throw ends the run and is named; the caller decides what that means.
	await assert.rejects(runHookGates("ping", "before", [doc()], ctx, "doc-before"), (error) => {
		assert.ok(error instanceof HookGateError);
		assert.equal(error.gate, "doc-before");
		assert.equal(error.reason, "doc-before says no");
		assert.match(error.message, /ping before gate doc-before threw: doc-before says no/);
		return true;
	});
	assert.equal(lines.splice(0).length, 2, "the kind's gate ran before the doc's threw");
	await assert.rejects(runHookGates("ping", "after", [doc()], ctx, "kind-after"), /ping after gate kind-after threw: kind-after says no/);
	// A hook gate edits nothing.
	assert.equal(git(["status", "--porcelain"], bridge), status);
	assert.equal(head(bridge), at);
});
