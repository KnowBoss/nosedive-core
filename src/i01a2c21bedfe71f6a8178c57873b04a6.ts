import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i78ddf929e50e55ada5261523fb50265f } from "./i78ddf929e50e55ada5261523fb50265f.ts";

export async function i01a2c21bedfe71f6a8178c57873b04a6(call: ActionCall): Promise<void> {
	switch (call.usage) {
		case "u78ddf929e50e55ada5261523fb50265f": // pass --check-provenance <repo>
			return i78ddf929e50e55ada5261523fb50265f(call.gate!);
		default:
			throw new Error(`check-provenance has no impl for ${call.usage}`);
	}
}
