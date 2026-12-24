import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335480c776ba8945020d0af333eb as mintUuid } from "./i01a1335480c776ba8945020d0af333eb.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { declaredStore, demoStoreRoot, normalizeFolder, repoDoc, storeBindings, writeBindings } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";

/**
 * The gh executable stores:bind runs: NOSEDIVE_GH when set (an absolute path), else gh on PATH.
 * Under the node test runner it refuses anything but an absolute NOSEDIVE_GH inside the temp dir, so no test reaches the real gh.
 *
 * @returns The executable to spawn.
 */
export function ghExecutable(): string {
	const gh = process.env.NOSEDIVE_GH;
	if (gh !== undefined && !isAbsolute(gh)) throw new Error(`NOSEDIVE_GH must be an absolute path, not ${gh}`);
	if (process.env.NODE_TEST_CONTEXT !== undefined) {
		const inside = gh !== undefined && !relative(tmpdir(), gh).startsWith("..") && !isAbsolute(relative(tmpdir(), gh));
		if (!inside) throw new Error(`refusing to run gh under the test runner: set NOSEDIVE_GH to a stub inside ${tmpdir()} (got ${gh ?? "gh on PATH"})`);
	}
	return gh ?? "gh";
}

/**
 * Binds one declared store to a registered data repo.
 *
 * @param key The store as cape/name.
 * @param repo The registered repo name.
 * @param options Its folder and explicit safety permissions.
 * @param ctx Where the hero is and how to confirm.
 * @returns Nothing; it writes the binding after validation.
 * @nosedive-feat 01a2a3ff-34bb-7602-8414-37c34ff2c12b
 */
export async function i2ad51e44911157dcaa786f704ebca29d(key: string, repo: string, options: { folder?: string; create: boolean; public: boolean; rebind: boolean }, ctx: Ctx): Promise<void> {
	declaredStore(ctx, key);
	const bridge = findBridge(ctx.cwd)!;
	if (options.create && options.public) throw new Error("--create always makes a private repo; do not give --public");
	if (options.create) {
		const gh = ghExecutable();
		const made = spawnSync(gh, ["repo", "create", repo, "--private"], { cwd: bridge.dir, encoding: "utf8" });
		if (made.status !== 0) throw new Error(`could not create private repo ${repo}: ${made.error?.message ?? made.stderr.trim()}`);
		const remote = spawnSync(gh, ["repo", "view", repo, "--json", "sshUrl", "--jq", ".sshUrl"], { cwd: bridge.dir, encoding: "utf8" });
		if (remote.status !== 0) throw new Error(`created ${repo}, but could not read its URL: ${remote.error?.message ?? remote.stderr.trim()}`);
		const id = mintUuid(); mkdirSync(bridge.reposDir!, { recursive: true });
		writeFileSync(join(bridge.reposDir!, `${id}.md`), `---\nkind: repo\nid: ${id}\nname: ${repo}\nmeta:\n  visibility: private\n  remotes:\n    origin: ${JSON.stringify(remote.stdout.trim())}\n---\n`);
		ctx.out(`created private repo ${repo}`);
	}
	const doc = repoDoc(bridge, repo);
	if (doc.public && !options.public) throw new Error(`${repo} is public; rerun with --public to bind real store data to it`);
	const bindings = storeBindings(bridge), old = bindings[key];
	if (old && !options.rebind) throw new Error(`${key} is already bound to ${old.repo} ${old.folder}; use --rebind to leave that data in place and bind elsewhere`);
	const folder = normalizeFolder(options.folder ?? key, bridge.configPath, key);
	const clashes = Object.entries(bindings).filter(([other, binding]) => other !== key && binding.repo === repo && (binding.folder === folder || binding.folder === "." || folder === "." || binding.folder.startsWith(`${folder}/`) || folder.startsWith(`${binding.folder}/`)));
	if (clashes.length && !options.rebind) throw new Error(`${repo} ${folder} is already bound to ${clashes.map(([other]) => other).join(", ")}; use --rebind to transfer it`);
	for (const [other] of clashes) delete bindings[other];
	const [capePart, storePart] = key.split("/") as [string, string];
	const demo = demoStoreRoot(bridge, capePart, storePart);
	if (existsSync(demo)) {
		ctx.out(`demo data stays at ${demo} and is not copied; bind anyway? [y/N]`);
		if (!/^y(?:es)?$/i.test((await ctx.stdin()).trim())) throw new Error("binding cancelled; demo data was left in place");
	}
	bindings[key] = { repo, folder }; writeBindings(bridge, bindings);
	ctx.out(`bound ${key} to ${repo} ${folder}`);
}
