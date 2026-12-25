import type { GateCtx } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a279fc96b97591a6543efd6ee04ff4 as openItems, bodyOffset, describeOpen } from "./i01a279fc96b97591a6543efd6ee04ff4.ts";

/**
 * Passes a plan once every task item in its body is checked.
 *
 * Reads the plan's body with open-items: with nothing open it prints `done: <n> items checked`, so the pass exits 0; otherwise it
 * refuses, listing the open items under their section and subsection headings, each heading with its checked/total. It writes nothing.
 *
 * @param ctx What the pass gives the gate: the plan passing through.
 * @returns Nothing; it throws while any item is open.
 * @nosedive-feat 01a14b30-ee4e-722f-961d-32bbb99bdb8a
 */
export async function i6940052583245de8ab191596cdf2a7f1(ctx: GateCtx): Promise<void> {
	const items = openItems(ctx.doc.body);
	if (items.open.length > 0) {
		const name = String(ctx.doc.fm.name ?? ctx.doc.id);
		throw new Error(`${name} is not done: ${items.open.length} of ${items.total} items open\n${describeOpen(items, bodyOffset(ctx.doc.text, ctx.doc.body))}`);
	}
	ctx.out(`done: ${items.checked} items checked`);
}
