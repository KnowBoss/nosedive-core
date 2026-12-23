import { spawn, spawnSync } from "node:child_process";

/** One pre-push gate a cape declares: its name, the command line the shell runs, and the seconds it may take. */
export type PrePushGate = { name: string; command: string; timeout: number };
/** A gate with the cape that declares it, by its short name, and where that cape's source lies, when it has one here. */
export type DeclaredGate = { cape: string; gate: PrePushGate; dir?: string };
/** What the gates are run with: the repo pushed from, the ref pushed to, the range pushed and its commits, oldest first. */
export type GatedPush = { repoDir: string; ref: string; range: string; commits: string[] };

/** The most commits a gate is given by name. */
const MAX_LISTED = 300;

type Outcome = { code: number | null; output: string; timedOut: boolean; failed?: string };

/** Kills a gate's shell and everything it started. */
function killTree(pid: number): void {
	try {
		if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
		else process.kill(-pid, "SIGKILL");
	} catch {
		// Gone already.
	}
}

/** Runs one gate in the shell, in the repo pushed from, its output kept in the order it came; past its timeout it is killed with all it started. */
function runGate(declared: DeclaredGate, push: GatedPush): Promise<Outcome> {
	return new Promise((resolve) => {
		const chunks: Buffer[] = [];
		let settled = false;
		const settle = (outcome: Omit<Outcome, "output">) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve({ ...outcome, output: Buffer.concat(chunks).toString("utf8") });
		};
		const child = spawn(declared.gate.command, {
			cwd: push.repoDir,
			shell: true,
			detached: process.platform !== "win32",
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				...process.env,
				NOSEDIVE_PUSH_REF: push.ref,
				NOSEDIVE_PUSH_RANGE: push.range,
				// Past this many the environment may not hold them, on Windows least of all; the range stands for them.
				...(push.commits.length <= MAX_LISTED ? { NOSEDIVE_PUSH_COMMITS: push.commits.join(" ") } : {}),
				...(declared.dir ? { NOSEDIVE_CAPE_DIR: declared.dir } : {}),
			},
		});
		child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
		child.stderr?.on("data", (chunk: Buffer) => chunks.push(chunk));
		const timer = setTimeout(() => {
			if (child.pid !== undefined) killTree(child.pid);
			child.stdout?.destroy();
			child.stderr?.destroy();
			settle({ code: null, timedOut: true });
		}, declared.gate.timeout * 1000);
		child.on("error", (error) => settle({ code: null, timedOut: false, failed: error.message }));
		child.on("close", (code) => settle({ code, timedOut: false }));
	});
}

/**
 * Runs every gate, in the order given, worn-cape order and each cape's in its declaration's order, and returns a refusal for each that
 * exits non-zero, times out or cannot start, its output verbatim under its cape's and gate's names. A refusal never skips the gates after it.
 * @see kb/01a2a450-1bc5-7d53-bd10-bce56c378808.md
 */
export async function i01a2a4501bc57d53bd10bce56c378808(gates: DeclaredGate[], push: GatedPush): Promise<string[]> {
	const refusals: string[] = [];
	for (const declared of gates) {
		const outcome = await runGate(declared, push);
		const head = `push to ${push.ref} blocked by the ${declared.cape} cape's pre-push gate ${declared.gate.name}`;
		const output = outcome.output.replace(/\s+$/, "");
		const shown = output ? `:\n${output}` : "";
		if (outcome.failed !== undefined) refusals.push(`${head}: it could not start: ${outcome.failed}`);
		else if (outcome.timedOut) refusals.push(`${head}: it timed out after ${declared.gate.timeout}s${output ? `; its output so far${shown}` : ""}`);
		else if (outcome.code !== 0) refusals.push(`${head} (exit ${outcome.code ?? "by signal"})${shown || ": it said nothing"}`);
	}
	return refusals;
}
