import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { capeName, declaredStore, removeDemoStore, storeBindings } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
/**
 * Wipes one demo store and never a live store.
 *
 * @param key The store as cape/name.
 * @param ctx Where the hero is and where to print.
 * @returns Nothing; it deletes only the selected demo path.
 * @nosedive-feat 01a2a3ff-34be-7113-b079-d8dd53638a37
 */
export async function if4f0817c25635463a08bfe9c12671274(key: string, ctx: Ctx): Promise<void> {
	const selected = declaredStore(ctx, key), bridge = findBridge(ctx.cwd)!, binding = storeBindings(bridge)[key];
	if (binding) throw new Error(`${key} is live in repo ${binding.repo}; stores:reset wipes demo stores only`);
	const path = removeDemoStore(bridge, capeName(selected.cape), selected.name); ctx.out(`reset demo store ${key}: ${path}`);
}
