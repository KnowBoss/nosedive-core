import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i2ad51e44911157dcaa786f704ebca29d } from "./i2ad51e44911157dcaa786f704ebca29d.ts";

export async function i01a2a3ff34bb7602841437c34ff2c12b(call: ActionCall) {
	if (call.usage === "u2ad51e44911157dcaa786f704ebca29d") return i2ad51e44911157dcaa786f704ebca29d(String(call.args.store), String(call.args.repo), { folder: call.args.folder as string | undefined, create: Boolean(call.args.create), public: Boolean(call.args.public), rebind: Boolean(call.args.rebind) }, call.ctx);
}
