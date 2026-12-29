import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { resolve } from "node:path";

/** A worktree's provenance: only `purpose` must be given, and `created` is now when it is not. @see kb/01a2c21b-d9a3-7334-bd25-ff79773250fb.md */
export type Provenance = {
	created?: string;
	purpose: string;
	creator?: string;
	session?: string;
	link?: string[];
	dependsOn?: string[];
	removeWhen?: string;
	expires?: string;
};

/** What was written: the file's path, the keys set by this call, and whether the worktree is locked now. */
export type Written = { path: string; set: string[]; locked: boolean };

const SCALARS = ["created", "purpose", "creator", "session", "removeWhen", "expires"] as const;
const LISTS = ["link", "dependsOn"] as const;
const SECTION = "provenance";

/**
 * Records why a worktree exists in `git rev-parse --git-path nosedive-provenance`, its own admin dir, with `git config -f`.
 *
 * A key already in the file is kept, so a second write never changes when a worktree was made or what a person set; a list value is
 * added once. When the file then names any `dependsOn`, a linked worktree is locked in the same step, so git refuses to remove it.
 *
 * @param worktree Any directory in the worktree.
 * @param fields What to record.
 * @returns The file's path, the keys this call set, and whether the worktree is locked.
 */
export function i01a2c21bd9a37334bd25ff79773250fb(worktree: string, fields: Provenance): Written {
	// Every value is checked before any is written, so a refusal writes nothing.
	const oneLine = (key: string, value: string) => {
		if (value.trim() === "" || /[\r\n]/.test(value)) throw new Error(`provenance ${key} must be one line of text: ${JSON.stringify(value)}`);
	};
	if (fields.purpose === undefined) throw new Error("provenance needs a purpose");
	for (const key of SCALARS) if (fields[key] !== undefined) oneLine(key, fields[key]);
	for (const key of LISTS) for (const value of fields[key] ?? []) oneLine(key, value);
	const path = provenancePath(worktree);
	const set: string[] = [];
	const values: Partial<Record<(typeof SCALARS)[number], string>> = { ...fields, created: fields.created ?? new Date().toISOString() };
	for (const key of SCALARS) {
		const value = values[key];
		if (value === undefined || config(path, "--get", `${SECTION}.${key}`).ok) continue;
		must(config(path, `${SECTION}.${key}`, value), `cannot record ${key} in ${path}`);
		set.push(key);
	}
	for (const key of LISTS) {
		const had = all(path, key);
		for (const value of fields[key] ?? []) {
			if (had.includes(value)) continue;
			must(config(path, "--add", `${SECTION}.${key}`, value), `cannot record ${key} in ${path}`);
			had.push(value);
			set.push(key);
		}
	}
	const locked = all(path, "dependsOn").length > 0 ? lock(worktree, config(path, "--get", `${SECTION}.purpose`).text) : lockState(worktree) !== undefined;
	return { path, set: [...new Set(set)], locked };
}

/** Where a worktree's provenance file is, whether or not it is there: in its own admin dir, never in its tree. */
export function provenancePath(worktree: string): string {
	const result = git(worktree, "rev-parse", "--path-format=absolute", "--git-path", "nosedive-provenance");
	must(result, `${worktree} is no git worktree`);
	return resolve(worktree, result.text);
}

/** A worktree's provenance as its file holds it, or nothing when it has none: a worktree with none needs a look. */
export function readProvenance(worktree: string): (Partial<Provenance> & { path: string }) | undefined {
	const path = provenancePath(worktree);
	if (!existsSync(path)) return undefined;
	const read: Partial<Provenance> & { path: string } = { path };
	for (const key of SCALARS) {
		const got = config(path, "--get", `${SECTION}.${key}`);
		if (got.ok) read[key] = got.text;
	}
	for (const key of LISTS) {
		const got = all(path, key);
		if (got.length > 0) read[key] = got;
	}
	return read;
}

/** Whether a provenance's `expires` date has passed on `today`, an ISO date. */
export function expired(provenance: Partial<Provenance>, today = new Date().toISOString().slice(0, 10)): boolean {
	return provenance.expires !== undefined && provenance.expires.slice(0, 10) < today;
}

/** A linked worktree's lock reason, or nothing when it is not locked; a main checkout is never locked. */
export function lockState(worktree: string): string | undefined {
	const top = git(worktree, "rev-parse", "--path-format=absolute", "--show-toplevel");
	const gitDir = git(worktree, "rev-parse", "--path-format=absolute", "--git-dir");
	if (!top.ok || !gitDir.ok) return undefined;
	const listed = git(worktree, "worktree", "list", "--porcelain", "-z");
	if (!listed.ok) return undefined;
	const record = listed.text.split("\0\0").map((each) => each.split("\0")).find((lines) => lines[0]?.startsWith("worktree ") && samePath(lines[0].slice(9), top.text));
	const line = record?.find((each) => each === "locked" || each.startsWith("locked "));
	return line === undefined ? undefined : line.slice(7);
}

/** Locks a linked worktree with a reason that points at its provenance, unless it is locked already. A main checkout cannot be, and need not be: git never removes one. */
function lock(worktree: string, purpose: string): boolean {
	if (lockState(worktree) !== undefined) return true;
	const gitDir = git(worktree, "rev-parse", "--path-format=absolute", "--git-dir");
	const common = git(worktree, "rev-parse", "--path-format=absolute", "--git-common-dir");
	if (gitDir.ok && common.ok && samePath(gitDir.text, common.text)) return false;
	const top = git(worktree, "rev-parse", "--path-format=absolute", "--show-toplevel");
	must(top, `${worktree} is no git worktree`);
	must(git(worktree, "worktree", "lock", "--reason", `${purpose}; see nosedive-provenance`, top.text), `cannot lock ${top.text}`);
	return true;
}

function all(path: string, key: string): string[] {
	const got = config(path, "--get-all", "-z", `${SECTION}.${key}`);
	return got.ok ? got.raw.split("\0").filter((value) => value !== "") : [];
}

function config(path: string, ...args: string[]): { ok: boolean; text: string; raw: string } {
	const result = spawnSync("git", ["config", "-f", path, ...args], { encoding: "utf8" });
	const ok = result.status === 0;
	return { ok, text: (ok ? result.stdout : result.stderr || result.stdout || "").trim(), raw: result.stdout ?? "" };
}

function git(cwd: string, ...args: string[]): { ok: boolean; text: string } {
	const result = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
	return { ok: result.status === 0, text: (result.status === 0 ? result.stdout : result.stderr || result.stdout || "").trim() };
}

function must(result: { ok: boolean; text: string }, what: string): void {
	if (!result.ok) throw new Error(`${what}: ${result.text}`);
}

function samePath(a: string, b: string): boolean {
	const spelled = (path: string) => {
		const text = (existsSync(path) ? realpathSync.native(path) : resolve(path)).replace(/\\/g, "/").replace(/\/+$/, "");
		return process.platform === "win32" ? text.toLowerCase() : text;
	};
	return spelled(a) === spelled(b);
}
