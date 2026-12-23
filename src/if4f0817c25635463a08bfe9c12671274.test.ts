import assert from "node:assert/strict";
import { test } from "node:test";
import { run, tempBridge } from "../test/harness.ts";

test("stores:reset refusal exits 1", async () => {
	const cwd = await tempBridge("reset-undeclared");
	const result = await run(["stores:reset", "no/store"], cwd);
	assert.equal(result.code, 1);
	assert.equal(result.err, "nosedive: no cape stores in this hero's config `capes`");
});
