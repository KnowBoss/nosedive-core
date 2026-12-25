import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { parse } from "yaml";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";

const QUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md$/i;

/** `source` is the config's text as some commit holds it, read in place of the file, which then need not exist. */
export function i01a13dee4b1d78f7a699c3777bf63587(dir: string, source?: string): Bridge | undefined {
	const nosedive = join(dir, ".nosedive");
	const configPath = join(nosedive, "config.yaml");
	if (source === undefined && !existsSync(configPath)) return undefined;
	const config = (parse(source ?? readFileSync(configPath, "utf8")) ?? {}) as Record<string, unknown>;
	const text = (value: unknown) => (typeof value === "string" ? value : undefined);

	const roots = (Array.isArray(config.roots) ? config.roots : []).flatMap((entry: unknown) => {
		// A root is its path, or `{ root: <path>, capes: own | inherit }` to say whether it also wears the primary root's capes.
		const spelled = entry !== null && typeof entry === "object" && !Array.isArray(entry) ? entry as Record<string, unknown> : undefined;
		const path = spelled ? spelled.root : entry;
		const id = typeof path === "string" ? QUID.exec(path)?.[1]?.toLowerCase() : undefined;
		if (!id) throw new Error(`${configPath}: each of \`roots\` is a path to a doc named by its quid, not ${JSON.stringify(entry)}; a root may also be { root: <path>, capes: own | inherit }`);
		const extra = spelled ? Object.keys(spelled).filter((key) => key !== "root" && key !== "capes") : [];
		if (extra.length > 0) throw new Error(`${configPath}: a root in \`roots\` takes only root and capes, not ${extra.join(", ")}`);
		const capes = spelled?.capes ?? "own";
		if (capes !== "own" && capes !== "inherit") throw new Error(`${configPath}: a root's capes is own or inherit, not ${JSON.stringify(capes)}`);
		const at = resolve(dir, path as string);
		return [{ id, dir: dirname(at), path: at, ...(capes === "inherit" ? { capes: "inherit" as const } : {}) }];
	});
	const workspace = text(config.workspace);
	const primary = roots.find((root) => root.id === text(config.id)?.toLowerCase()) ?? roots[0];
	const wanted = process.env.NOSEDIVE_AT;
	const base = roots.find((root) => root.id === selectRoot(roots, wanted)) ?? primary;
	const plain = !selectRoot(roots, wanted) && wanted && isAbsolute(wanted) ? wanted : undefined;
	return {
		dir: resolve(dir),
		configPath,
		config,
		id: text(config.id) ?? primary?.id,
		roots,
		kbDir: primary?.dir ?? resolve(dir, "kb"),
		root: primary?.id,
		activeRoot: base?.id,
		targetDir: plain ?? base?.dir ?? resolve(dir, "kb"),
		workspace: workspace === undefined ? undefined : resolve(dir, workspace),
		kindsDir: join(nosedive, "kinds"),
		reposDir: join(nosedive, "repos"),
	};
}

/** The root a base selection names, by its quid, its doc's name or its directory's name; launch refuses a name the hero has no root by. */
export function selectRoot(roots: { id: string; dir: string; path: string }[], wanted: string | undefined): string | undefined {
	if (!wanted) return undefined;
	const named = (path: string) => /^name:\s*(.+?)\s*$/m.exec(existsSync(path) ? readFileSync(path, "utf8") : "")?.[1]?.replace(/^"|"$/g, "");
	return roots.find((root) => root.id === wanted.toLowerCase() || named(root.path) === wanted || basename(root.dir) === wanted || root.dir === resolve(wanted))?.id;
}
