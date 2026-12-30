import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i33a762116d31530193e60ce3c2aae23c } from "./i33a762116d31530193e60ce3c2aae23c.ts";

export async function i01a2c21bedfe71f6a8178c57873b04a6(call: ActionCall): Promise<void> {
	switch (call.usage) {
		case "u33a762116d31530193e60ce3c2aae23c": // pass --worktree-audit <repo>
			return i33a762116d31530193e60ce3c2aae23c(call.gate!);
		default:
			throw new Error(`worktree-audit has no impl for ${call.usage}`);
	}
}
