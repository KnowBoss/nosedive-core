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
 * added once. A linked worktree with an existing or new dependency is locked before its provenance is written, so git refuses to remove it.
 *
 * @param worktree Any directory in the worktree.
 * @param fields What to record.
 * @returns The file's path, the keys this call set, and whether the worktree is locked.
 */
export function i01a2c21bd9a37334bd25ff79773250fb(worktree: string, fields: Provenance): Written {
	// Every value is checked before any is written, so a refusal writes nothing.
	const validate = (key: string, value: string) => {
		const problem = valueProblem(key, value);
		if (problem) throw new Error(`provenance ${key} ${problem}: ${JSON.stringify(value)}`);
	};
	if (fields.purpose === undefined) throw new Error("provenance needs a purpose");
	for (const key of SCALARS) if (fields[key] !== undefined) validate(key, fields[key]);
	for (const key of LISTS) for (const value of fields[key] ?? []) validate(key, value);
	const path = provenancePath(worktree);
	const existing = existsSync(path) ? readFields(path) : {};
	if (existing === undefined) throw new Error(`cannot read valid provenance fields in ${path}`);
	// Protect a dependency before any config write: even a failed or interrupted write leaves its linked worktree locked.
	const hasDependency = (existing.dependsOn?.length ?? 0) > 0 || (fields.dependsOn?.length ?? 0) > 0;
	const locked = hasDependency ? lock(worktree, existing.purpose ?? fields.purpose) : lockState(worktree) !== undefined;
	const set: string[] = [];
	const values: Partial<Record<(typeof SCALARS)[number], string>> = { ...fields, created: fields.created ?? new Date().toISOString() };
	for (const key of SCALARS) {
		const value = values[key];
		if (value === undefined || existing[key] !== undefined) continue;
		must(config(path, `${SECTION}.${key}`, value), `cannot record ${key} in ${path}`);
		set.push(key);
	}
	for (const key of LISTS) {
		const had = existing[key] ?? [];
		for (const value of fields[key] ?? []) {
			if (had.includes(value)) continue;
			must(config(path, "--add", `${SECTION}.${key}`, value), `cannot record ${key} in ${path}`);
			had.push(value);
			set.push(key);
		}
	}
	return { path, set: [...new Set(set)], locked };
}

/** Where a worktree's provenance file is, whether or not it is there: in its own admin dir, never in its tree. */
export function provenancePath(worktree: string): string {
	const result = git(worktree, "rev-parse", "--path-format=absolute", "--git-path", "nosedive-provenance");
	must(result, `${worktree} is no git worktree`);
	return resolve(worktree, result.text);
}

/** A worktree's provenance, or nothing when it is missing, unreadable, malformed or incomplete: it needs a look. */
export function readProvenance(worktree: string): (Provenance & { path: string; created: string }) | undefined {
	let path: string;
	try {
		path = provenancePath(worktree);
	} catch {
		return undefined;
	}
	const fields = readFields(path);
	if (!fields?.created || !fields.purpose) return undefined;
	return { path, ...fields, created: fields.created, purpose: fields.purpose };
}

/** Reads one config snapshot, without following includes. A failed read, unknown field or ambiguous scalar is not a record. */
function readFields(path: string): Partial<Provenance> | undefined {
	const got = config(path, "--no-includes", "--null", "--list");
	if (!got.ok) return undefined;
	const read: Partial<Provenance> = {};
	for (const entry of got.raw.split("\0").filter(Boolean)) {
		const newline = entry.indexOf("\n");
		if (newline === -1) return undefined;
		const name = entry.slice(0, newline);
		const value = entry.slice(newline + 1);
		const scalar = SCALARS.find((key) => name === `${SECTION}.${key.toLowerCase()}`);
		const list = LISTS.find((key) => name === `${SECTION}.${key.toLowerCase()}`);
		if (scalar) {
			if (read[scalar] !== undefined || valueProblem(scalar, value)) return undefined;
			read[scalar] = value;
		} else if (list) {
			if (valueProblem(list, value)) return undefined;
			(read[list] ??= []).push(value);
		} else return undefined;
	}
	return read;
}

/** Both the writer and reader check known values; blank or invalid dates must not look like valid provenance. */
function valueProblem(key: string, value: string): string | undefined {
	if (value.trim() === "" || /[\r\n\0]/.test(value)) return "must be one line of text";
	if (key === "expires" && !isoDate(value)) return "must be an ISO date";
	if (key === "created" && (!isoDate(value.slice(0, 10)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value)))) return "must be an ISO timestamp";
	return undefined;
}

function isoDate(value: string): boolean {
	const time = Date.parse(value);
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** Whether a provenance's `expires` date has passed on `today`, an ISO date. */
export function expired(provenance: Partial<Provenance>, today = new Date().toISOString().slice(0, 10)): boolean {
	return provenance.expires !== undefined && isoDate(provenance.expires) && provenance.expires < today;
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
