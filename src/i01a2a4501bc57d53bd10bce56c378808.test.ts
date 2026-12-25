// pre-push-gates
import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { test } from "node:test";
import { gitRepo, tempDir } from "../test/harness.ts";
import { i01a2a4501bc57d53bd10bce56c378808 as runPrePushGates, type DeclaredGate } from "./i01a2a4501bc57d53bd10bce56c378808.ts";

// Gate commands are node one-liners in double quotes, with no $ or inner double quote, so sh and cmd.exe read them alike.
const node = (script: string) => `node -e "${script}"`;
const gate = (cape: string, name: string, command: string, timeout = 30, dir?: string): DeclaredGate => ({ cape, gate: { name, command, timeout }, ...(dir ? { dir } : {}) });

function push() {
	return { repoDir: gitRepo("pre-push-gates"), ref: "refs/heads/nosedive/x/feat/y", range: "aaaa..bbbb", commits: ["c1", "c2"] };
}

test("a gate that exits 0 passes and says nothing; one that refuses is shown verbatim under its cape's and gate's names", async () => {
	const refusals = await runPrePushGates([
		gate("test-cape", "quiet", node("console.log('all good')")),
		gate("test-cape", "shape", node("console.error('line one'); console.error('  line two, indented'); process.exit(3)")),
	], push());
	assert.deepEqual(refusals, ["push to refs/heads/nosedive/x/feat/y blocked by the test-cape cape's pre-push gate shape (exit 3):\nline one\n  line two, indented"]);
});

test("every gate runs, in the order given, though one before it refused; a silent refusal says so", async () => {
	const seen = tempDir("pre-push-gates-order");
	const mark = (name: string) => node(`require('fs').appendFileSync(require('path').join(process.argv[1], 'order'), '${name} ')`) + ` "${seen}"`;
	const refusals = await runPrePushGates([
		gate("first-cape", "a", `${mark("a")} && ${node("process.exit(1)")}`),
		gate("first-cape", "b", mark("b")),
		gate("second-cape", "c", `${mark("c")} && ${node("process.exit(2)")}`),
	], push());
	assert.equal(readFileSync(`${seen}/order`, "utf8"), "a b c ");
	assert.deepEqual(refusals, [
		"push to refs/heads/nosedive/x/feat/y blocked by the first-cape cape's pre-push gate a (exit 1): it said nothing",
		"push to refs/heads/nosedive/x/feat/y blocked by the second-cape cape's pre-push gate c (exit 2): it said nothing",
	]);
});

test("a gate that outlives its timeout is killed and refuses, saying so with its output so far", async () => {
	const started = Date.now();
	const refusals = await runPrePushGates([gate("test-cape", "slow", node("console.log('started'); setTimeout(function () {}, 60000)"), 1)], push());
	assert.ok(Date.now() - started < 20_000, "it does not wait for the gate");
	assert.deepEqual(refusals, ["push to refs/heads/nosedive/x/feat/y blocked by the test-cape cape's pre-push gate slow: it timed out after 1s; its output so far:\nstarted"]);
});

test("a command the shell cannot find refuses with the shell's own words", async () => {
	const [refusal, ...rest] = await runPrePushGates([gate("test-cape", "gone", "no-such-gate-command-anywhere")], push());
	assert.equal(rest.length, 0);
	assert.match(refusal!, /^push to refs\/heads\/nosedive\/x\/feat\/y blocked by the test-cape cape's pre-push gate gone \(exit \d+\):\n.*no-such-gate-command-anywhere/s);
});

test("runs in the repo pushed from, given the ref, the range, the commits and the cape's directory", async () => {
	const at = push();
	const capeDir = tempDir("pre-push-gates-cape");
	const show = node("console.log(JSON.stringify([process.cwd(), process.env.NOSEDIVE_PUSH_REF, process.env.NOSEDIVE_PUSH_RANGE, process.env.NOSEDIVE_PUSH_COMMITS, process.env.NOSEDIVE_CAPE_DIR])); process.exit(1)");
	const [refusal] = await runPrePushGates([gate("test-cape", "env", show, 30, capeDir)], at);
	const shown = JSON.parse(refusal!.split("\n")[1]!) as string[];
	const real = realpathSync.native;
	assert.equal(real(shown[0]!), real(at.repoDir));
	assert.deepEqual(shown.slice(1), [at.ref, at.range, "c1 c2", capeDir]);
});
