import type { GateCtx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a279fc96b97591a6543efd6ee04ff4 as openItems, bodyOffset, describeOpen } from "./i01a279fc96b97591a6543efd6ee04ff4.ts";

/**
 * Refuses to drop a plan while any task item in its body is open, naming them.
 *
 * On a drop, a plan with no after state, it reads the plan's body as it was with open-items and refuses while any item is open,
 * listing them under their headings as plan-done does. On a mint or an edit it does nothing, so a plan can be written half done.
 *
 * @param ctx What crud gives the gate: the plan as it was and as it will be.
 * @returns Nothing; it throws to refuse the drop.
 * @nosedive-feat 01a14b30-ee4e-722f-961d-32bbb99bdb8a
 */
export async function i41514a8417425b8992339f4d30529d3f(ctx: GateCtx): Promise<void> {
	if (ctx.after || !ctx.before) return;
	const items = openItems(ctx.before.body);
	if (items.open.length === 0) return;
	const name = String(ctx.before.fm.name ?? ctx.doc.id);
	const offset = ctx.doc.body === ctx.before.body ? bodyOffset(ctx.doc.text, ctx.doc.body) : 0;
	throw new Error(
		`${name} has ${items.open.length} of ${items.total} items open; check each once it is verified true, then drop it\n${describeOpen(items, offset)}`,
	);
}
