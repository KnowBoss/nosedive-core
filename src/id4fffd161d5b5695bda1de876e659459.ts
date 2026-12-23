import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { declaredCapes, store, storeBindings, storeKey } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";

/**
 * Lists every declared store of the capes this hero wears.
 *
 * @param live Whether to refuse demo stores.
 * @param ctx Where the hero is and where to print.
 * @returns Nothing; it prints one line per store.
 * @nosedive-feat 01a2a3ff-34ba-7a2f-a1d2-828e42506d8f
 */
export async function id4fffd161d5b5695bda1de876e659459(live: boolean, ctx: Ctx): Promise<void> {
	const capes = declaredCapes(ctx);
	if (!capes.length) { ctx.out("no worn cape declares a store"); return; }
	const bridge = findBridge(ctx.cwd)!;
	const bindings = storeBindings(bridge);
	for (const cape of capes) for (const declaration of cape.stores ?? []) {
		const key = storeKey(cape, declaration.name), resolved = store(cape, declaration.name, { ctx, quiet: true }), binding = bindings[key];
		if (live && resolved.mode === "demo") throw new Error(`${key} is demo at ${resolved.dir}; run nosedive stores:bind ${key} <repo doc>`);
		const why = resolved.mode === "demo" ? resolved.forced ? "forced by NOSEDIVE_DEMO=1; bound data is not shown" : "unbound" : `${binding!.repo} ${binding!.folder}`;
		ctx.out(`${key}: ${resolved.mode} (${why}), ${resolved.unpushed} unpushed, ${resolved.dir}`);
	}
}
