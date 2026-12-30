import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i6940052583245de8ab191596cdf2a7f1 } from "./i6940052583245de8ab191596cdf2a7f1.ts";

export async function i01a279fcae0f7519a18cbce53305da7f(call: ActionCall): Promise<void> {
	switch (call.usage) {
		case "u6940052583245de8ab191596cdf2a7f1": // pass --done <plan>
			return i6940052583245de8ab191596cdf2a7f1(call.gate!);
		default:
			throw new Error(`plan-done has no impl for ${call.usage}`);
	}
}
