import type { ActionCall } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i07784d1619595124ae12b504ce58e251 } from "./i07784d1619595124ae12b504ce58e251.ts";

export async function i01a2c21bedfe71f6a8178c57873b04a6(call: ActionCall): Promise<void> {
	const { args, ctx } = call;
	switch (call.usage) {
		case "u07784d1619595124ae12b504ce58e251":
			// provenance [<repo>]
			return i07784d1619595124ae12b504ce58e251(args.repo === undefined ? undefined : String(args.repo), ctx);
		default:
			throw new Error(`provenance has no impl for ${call.usage}`);
	}
}
