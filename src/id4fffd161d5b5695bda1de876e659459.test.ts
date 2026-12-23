import assert from "node:assert/strict";
import { test } from "node:test";
import { run, tempBridge } from "../test/harness.ts";

test("stores says when no worn cape declares stores", async () => {
	const cwd = await tempBridge("stores-empty");
	const result = await run(["stores"], cwd);
	assert.equal(result.code, 0, result.err);
	assert.equal(result.out, "no worn cape declares a store");
});
