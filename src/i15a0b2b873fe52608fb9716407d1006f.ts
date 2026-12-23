import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { declaredCapes, declaredStore, pushStore, store as resolveStore, storeKey } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
/**
 * Retries held store saves without making another commit.
 *
 * @param key One store as cape/name, or every store when absent.
 * @param live Whether to refuse demo mode.
 * @param ctx Where the hero is and where to print.
 * @returns Nothing; its result sets the command's documented exit code.
 * @nosedive-feat 01a2a3ff-34bd-7993-a7b0-b46957222c83
 */
export async function i15a0b2b873fe52608fb9716407d1006f(key: string | undefined, live: boolean, ctx: Ctx): Promise<void> {
	const stores = key ? [declaredStore(ctx, key)] : declaredCapes(ctx).flatMap((cape) => (cape.stores ?? []).map((declaration) => ({ cape, name: declaration.name })));
	if (!stores.length) { ctx.out("no worn cape declares a store"); return; }
	let code = 0;
	for (const item of stores) {
		const key = storeKey(item.cape, item.name);
		if (live) { const resolved = resolveStore(item.cape, item.name, { ctx, quiet: true }); if (resolved.mode === "demo") throw new Error(`${key} is demo at ${resolved.dir}; run nosedive stores:bind ${key} <repo doc>`); }
		const outcome = await pushStore(item.cape, item.name, ctx);
		ctx.out(outcome.line);
		if (outcome.kind === "held") ctx.out(`next: nosedive stores:push ${key} when back online`);
		if (outcome.kind === "conflict") { for (const file of outcome.files) ctx.out(file); ctx.out(`next: resolve the conflict in the dock, then nosedive stores:push ${key}`); }
		code = Math.max(code, outcome.code);
	}
	ctx.exitCode = code;
}
