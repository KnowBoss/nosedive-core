import { join } from "node:path";
import { homedir } from "node:os";
import type { Ctx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a1335485c67c95b7efdf2f0e03cfd6 as findBridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { declaredStore, repoDoc, storeBindings, storeDockHolds, writeBindings } from "./i01a2a3ff34b9788ba83288ff73a46a80.ts";
/**
 * Removes one store binding without touching live data.
 *
 * @param key The store as cape/name.
 * @param ctx Where the hero is and where to print.
 * @returns Nothing; it refuses held saves and stopped conflicts.
 * @nosedive-feat 01a2a3ff-34bc-7c64-903d-0b8e8fe3f4a4
 */
export async function i2f62d65a0fbe5b9eb6398c40048037a6(key: string, ctx: Ctx): Promise<void> {
	declaredStore(ctx, key); const bridge = findBridge(ctx.cwd)!; const bindings = storeBindings(bridge), binding = bindings[key];
	if (!binding) throw new Error(`${key} is not bound`);
	const doc = repoDoc(bridge, binding.repo), dock = join(process.env.NOSEDIVE_USER_DIR || join(homedir(), ".nosedive"), "docks", bridge.id!, doc.id);
	const holds = storeDockHolds(dock); if (holds) throw new Error(`${key} cannot be unbound: ${dock} holds ${holds}; run nosedive stores:push ${key} or resolve the stopped conflict first`);
	delete bindings[key]; writeBindings(bridge, bindings); ctx.out(`unbound ${key}; live data remains in ${dock}`);
}
