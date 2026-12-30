import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i41514a8417425b8992339f4d30529d3f } from "./i41514a8417425b8992339f4d30529d3f.ts";

export async function i01a279fdb69f7b4c8a6a35e98b350071(call: ActionCall): Promise<void> {
	switch (call.usage) {
		case "u41514a8417425b8992339f4d30529d3f": // +before crud plan
			return i41514a8417425b8992339f4d30529d3f(call.gate!);
		default:
			throw new Error(`plan-drop has no impl for ${call.usage}`);
	}
}
