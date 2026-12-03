import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import { i01a13354850c7ba3ba5b8ac41a7b6b11 as listKbDocs } from "./i01a13354850c7ba3ba5b8ac41a7b6b11.ts";

const COMMIT = /^[0-9a-f]{40}$/;

/** A repo doc the package ships: the cape's repo, pinned at the commit publish tested with this core. */
export type PackagedRepo = { id: string; name: string; path: string; commit: string };

/** Where the running core's package keeps its repo docs, if anywhere. */
export function packagedReposDir(core: Pick<Cape, "url">): string | undefined {
	if (process.env.NOSEDIVE_PACKAGED_REPOS) return process.env.NOSEDIVE_PACKAGED_REPOS;
	return core.url?.startsWith("file:") ? join(dirname(fileURLToPath(core.url)), "..", "repos") : undefined;
}

/** The repo docs the running core's package ships, each pinned to the commit it was tested at. */
export function i01a239d0660d7844a909331aa1c6bded(core: Pick<Cape, "url">): PackagedRepo[] {
	const dir = packagedReposDir(core);
	if (!dir || !existsSync(dir)) return [];
	return listKbDocs(dir).flatMap((doc) => {
		const commit = (doc.fm.meta as { commit?: unknown } | undefined)?.commit;
		if (doc.fm.kind !== "repo" || typeof commit !== "string" || !COMMIT.test(commit)) return [];
		return [{ id: String(doc.fm.id), name: String(doc.fm.name), path: doc.path, commit }];
	});
}

/** The packaged repo whose id or name `wanted` is. */
export function findPackagedRepo(core: Pick<Cape, "url">, wanted: string): PackagedRepo | undefined {
	return i01a239d0660d7844a909331aa1c6bded(core).find((repo) => repo.id === wanted.toLowerCase() || repo.name === wanted);
}
