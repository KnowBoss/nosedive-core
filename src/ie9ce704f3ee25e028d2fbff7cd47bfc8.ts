import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a1335487317576a0afd03506ef5555 as readSource } from "./i01a1335487317576a0afd03506ef5555.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a13354894273b1be253424511ba82c as commitFiles } from "./i01a13354894273b1be253424511ba82c.ts";
import { pinOf, i01a147171f057d019118aaa1f269f5fd as findKind, undeclaredKind, unknownKind } from "./i01a147171f057d019118aaa1f269f5fd.ts";
import { i01a18e2a3b4b798d98068d4778a158e6 as docKind } from "./i01a18e2a3b4b798d98068d4778a158e6.ts";
import { i01a138b2b8ef7e8097e19d599ba39bcc as checkMeta } from "./i01a138b2b8ef7e8097e19d599ba39bcc.ts";
import { i01a141f869c07c4da8288927a559c8ae as mintKbDoc } from "./i01a141f869c07c4da8288927a559c8ae.ts";
import { i01a13354850c7ba3ba5b8ac41a7b6b11 as listKbDocs } from "./i01a13354850c7ba3ba5b8ac41a7b6b11.ts";
import { i01a19005c109715583553072f4e38dc4 as commitSubject } from "./i01a19005c109715583553072f4e38dc4.ts";
import { i01a14ab1d36771eea2bc6f13bdeb0526 as editKbDocs, noteMinted } from "./i01a14ab1d36771eea2bc6f13bdeb0526.ts";
import { discardMinted, gateEdit } from "./i01a1b453a16c799bb9ce20fad1a9075b.ts";
import { i01a13354867d7a528cbad55b80708e50 as mergePatch } from "./i01a13354867d7a528cbad55b80708e50.ts";
import { sectionPath, writeSection } from "./i794ab6e0060f5ede8b0148203fe6df81.ts";

const KIND_OF_KINDS = "01a138b2-b8e9-7f63-9068-f1439b9cb8c9";
const REPO_KIND = "01a138b2-b8eb-79e8-9d77-6e8379ec18e3";

/**
 * Mints a new doc of a kind from a gist, and commits it.
 *
 * The doc is written to the target, the hero's kb unless `--at` names another directory (kinds and repos always go where the hero reads them), with a new id. Its meta is checked against its kind's schema, its sections are written, its kind's crud gates may shape it, and it is committed; whatever fails leaves nothing behind. A repo needs a name and a reachable `meta.remotes.origin`.
 *
 * @param doc What to mint: its kind, its gist, and optionally its name, its `--meta` source, its `--meta:<path>` values and its `--section:<path>` texts.
 * @param ctx Where it runs, and how it reads and prints.
 * @returns Nothing; it prints the new doc's path from the hero.
 * @nosedive-feat 01a1336b-c0b8-7cde-b7c6-285196062297
 */
export async function ie9ce704f3ee25e028d2fbff7cd47bfc8(
	doc: { kind: string; gist: string; name: string | undefined; meta: string | undefined; keyed?: Record<string, unknown>; sections?: Record<string, string> },
	ctx: Ctx,
): Promise<void> {
	const bridge = findBridge(ctx.cwd);
	if (!bridge) throw new Error("not in a bridge: run `nosedive seed` first");
	const sourced = doc.meta === undefined ? {} : await readSource(doc.meta, ctx);
	if (sourced === null || typeof sourced !== "object" || Array.isArray(sourced)) throw new Error("--meta takes a mapping");
	// Keyed meta overrides the source's same keys, and a null removes one.
	const meta = (mergePatch(sourced, doc.keyed ?? {}) ?? {}) as Record<string, unknown>;
	const kind = findKind(doc.kind, bridge, ctx.capes);
	if (!kind) throw doc.kind.includes(":") ? unknownKind(doc.kind, bridge, ctx.capes) : undeclaredKind(doc.kind, bridge, ctx.capes);
	if (kind.id === KIND_OF_KINDS && doc.name === "kind") throw new Error("only core declares the kind named kind");
	const kbDir = targetDir(bridge, kind.id);
	const warning = checkMeta(doc.kind, meta, bridge, ctx.capes);
	if (warning) ctx.err(`nosedive: ${warning}`);

	if (kind.id === REPO_KIND) checkRepo(bridge, kbDir, doc.name, meta as Record<string, unknown>);
	// The repo holding the doc says whose kind is its own; any other kind is named by a canonical scope.
	const holder = docKind({ fm: { kind: kind.name }, path: join(kbDir, "doc.md") }).owner;
	const scopes = kind.owner !== holder ? [{ [kind.owner]: { canonical: true, ...pinOf(kind, bridge) } }] : undefined;
	const minted = mintKbDoc(kbDir, { kind: kind.name, gist: doc.gist, name: doc.name, meta: meta as Record<string, unknown>, scopes });
	// Its kind's crud gates see it minted and may shape it; whatever fails, it goes again (see crud-gates).
	const discard = [minted.path];
	try {
		noteMinted(minted.path);
		const edit = editKbDocs(ctx.cwd, ctx.capes[0]!.version, ctx.capes, (warning) => ctx.err(`nosedive: ${warning}`));
		// A doc minted into a plain directory of the hero is in no root, so no later crud finds it either, and it has no gates.
		const mintedDoc = located(() => edit.doc(minted.id));
		const sections = Object.entries(doc.sections ?? {});
		if (sections.length > 0) {
			if (!mintedDoc) throw new Error(`${relative(bridge.dir, minted.path).replace(/\\/g, "/")} is in no root of the hero, so crud cannot write its sections`);
			for (const [path, text] of sections) writeSection(edit, minted.id, sectionPath(path), text);
		}
		// Its sections are written before its gates see it, so they see it whole.
		if (mintedDoc) await gateEdit(edit, ctx, [mintedDoc], discard);
		if (mintedDoc && edit.touched().length > 0) edit.commit({ action: "crud", what: doc.kind }, [mintedDoc]);
		// git finds the repo holding the doc from its directory, a checkout's included.
		else commitFiles(kbDir, [minted.path], commitSubject(bridge, "crud", doc.kind, [], ctx.capes), ctx.capes[0]!.version);
	} catch (error) {
		discardMinted(discard);
		throw error;
	}
	ctx.out(relative(bridge.dir, minted.path).replace(/\\/g, "/"));
}

function located<T>(find: () => T): T | undefined {
	try {
		return find();
	} catch {
		return undefined;
	}
}

/** A repo is written only with a name unique where it goes, and an origin git reaches. */
function checkRepo(bridge: Bridge, kbDir: string, name: string | undefined, meta: Record<string, unknown>): void {
	if (!name) throw new Error("a repo needs --name, which names its checkout");
	if (existsSync(kbDir) && listKbDocs(kbDir).some((doc) => doc.fm.name === name)) throw new Error(`a repo named ${name} is registered already`);
	const origin = ((meta.remotes ?? {}) as Record<string, unknown>).origin;
	if (typeof origin !== "string" || !origin) throw new Error("a repo needs meta.remotes.origin, where its checkouts fetch from and push to");
	const url = /^[a-z][a-z0-9+.-]*:\/\/|^git@/i.test(origin) || isAbsolute(origin) ? origin : resolve(bridge.dir, origin);
	const reached = spawnSync("git", ["ls-remote", "-q", url, "HEAD"], { encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
	if (reached.status !== 0) throw new Error(`cannot reach ${origin}, so no repo was registered: ${(reached.stderr || reached.stdout).trim()}`);
}

/**
 * Core's repos go where the hero reads them; any other doc, a kind included, goes in the target: kinds live in the kb of
 * any root and are shared by all of them (kinds-in-kb), `.nosedive/kinds/` being deprecated.
 */
function targetDir(bridge: Bridge, kindId: string | undefined): string {
	const managed = kindId === REPO_KIND ? bridge.reposDir : undefined;
	if (!managed) return bridge.targetDir;
	if (process.env.NOSEDIVE_AT) throw new Error(`core's repos live in ${relative(bridge.dir, managed).replace(/\\/g, "/")}, where the hero reads them, whatever base is selected: drop --at`);
	return managed;
}
