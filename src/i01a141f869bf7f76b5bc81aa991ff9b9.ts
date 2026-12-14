import { join } from "node:path";
import type { Cape } from "./i01a1336a958f71c7beec4db3195c7966.ts";
import type { Bridge } from "./i01a1335485c67c95b7efdf2f0e03cfd6.ts";
import { i01a1934563e77ed886f06d04416385ef as localCapes } from "./i01a1934563e77ed886f06d04416385ef.ts";
import { i01a13354845c7253a55b60bba87285d8 as findKbDoc } from "./i01a13354845c7253a55b60bba87285d8.ts";
import { i01a1337d2c14754f9772dc22c1f2edfc as findRepoDoc } from "./i01a1337d2c14754f9772dc22c1f2edfc.ts";
import { i01a1337c810a7456876b831d0c873396 as capeManifest, type CapeBuild } from "./i01a1337c810a7456876b831d0c873396.ts";

export const COMMIT = /^[0-9a-f]{40}$/;
const QUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.md)?$/;

export type ConfiguredCape = {
	/** As messages name it: `<repo>` or `<repo>@<ref>`. */
	spec: string;
	name: string;
	/** What builds use: the link's commit pin, else its branch, tag or commit; empty for the trunk. */
	ref: string;
	/** The link's own ref, the branch, tag or commit it follows past any pin; empty for the trunk. */
	follow: string;
	/** Its repo doc; undefined when the bridge has none it can clone from. */
	repo?: { id: string; name: string; remote: string; dir?: string };
	/** Its newest build for this core at that ref, if any. */
	build?: CapeBuild;
};

/** A link key naming the root of one of the hero's local capes: that cape, built from where it lies. */
function localCape(bridge: Bridge, key: string): { id: string; name: string; dir: string } | undefined {
	const id = QUID.exec(key)?.[1];
	const found = id ? localCapes(bridge).find((cape) => cape.id === id) : undefined;
	return found ? { id: found.id, name: found.name, dir: found.dir } : undefined;
}

/**
 * The capes the target root wears: its links whose rel's role is `cape`, each to a repo doc; `ref` is what builds use, its `commit` pin
 * when it has one, `follow` its own `ref`; `key` and `link` are the link as the root writes it.
 */
export function wornCapes(bridge: Bridge): { id: string; name: string; ref: string; follow: string; dir?: string; key: string; link: Record<string, unknown> }[] {
	const base = bridge.roots.find((root) => root.id === bridge.activeRoot);
	const doc = base ? findKbDoc(base.dir, base.id) : undefined;
	const links = Array.isArray(doc?.fm.links) ? (doc.fm.links as unknown[]) : [];
	return links.flatMap((link) =>
		Object.entries((link ?? {}) as Record<string, { rel?: unknown; ref?: unknown; commit?: unknown } | null>).flatMap(([key, value]) => {
			if (typeof value?.rel !== "string" || value.rel.split(".").at(-1) !== "cape" || value.rel === "supersedes.cape") return [];
			const id = QUID.exec(key)?.[1];
			const repo = id ? findKbDoc(bridge.reposDir ?? join(bridge.dir, ".nosedive", "repos"), id) : undefined;
			if (!repo) {
				const local = localCape(bridge, key);
				if (local) return [{ ...local, ref: "", follow: "", key, link: value }];
				throw new Error(`the base ${String(doc!.fm.name)} wears ${key}, which is no repo doc or local cape`);
			}
			const follow = typeof value.ref === "string" ? value.ref : "";
			return [{ id: id!, name: String(repo.fm.name), ref: typeof value.commit === "string" && COMMIT.test(value.commit) ? value.commit : follow, follow, key, link: value }];
		}),
	);
}

/**
 * The capes the target root wears, then, when its config says `capes: inherit`, the primary root's that it does not wear itself.
 * Only these are inherited: `wornCapes` stays the root's own links, which attach and detach edit.
 */
function wornWithInherited(bridge: Bridge): ReturnType<typeof wornCapes> {
	const own = wornCapes(bridge);
	const base = bridge.roots.find((root) => root.id === bridge.activeRoot);
	if (base?.capes !== "inherit" || !bridge.root || base.id === bridge.root) return own;
	const inherited = wornCapes({ ...bridge, activeRoot: bridge.root }).filter((cape) => !own.some((mine) => mine.id === cape.id));
	return [...own, ...inherited];
}

export function i01a141f869bf7f76b5bc81aa991ff9b9(bridge: Bridge, core: Cape): ConfiguredCape[] {
	const builds = capeManifest(bridge.dir);
	return wornWithInherited(bridge).map(({ id, name, ref, follow, dir }) => {
		let repo: ConfiguredCape["repo"];
		try {
			repo = dir ? { id, name, remote: "", dir } : findRepoDoc(bridge, name);
		} catch {
			repo = undefined;
		}
		const build = builds
			.filter((build) => build.repo === repo?.id && build.core === core.id && (COMMIT.test(ref) ? build.commit === ref : build.ref === ref))
			.sort((a, b) => a.builtAt.localeCompare(b.builtAt))
			.at(-1);
		return { spec: follow ? `${name}@${follow}` : name, name, ref, follow, repo, build };
	});
}

/**
 * The capes answering for `action` among those that provide it: `live` is what no other provider supersedes, `dropped` what one does.
 * Providers that supersede each other, directly or round a cycle, are `cyclic`, and then nothing is dropped.
 */
export function providers(capes: ConfiguredCape[], action: string): { live: ConfiguredCape[]; dropped: ConfiguredCape[]; cyclic: ConfiguredCape[] } {
	const providing = capes.filter((cape) => cape.build?.actions?.[action] !== undefined);
	const supersedes = (a: ConfiguredCape, b: ConfiguredCape) => a !== b && b.build?.owner !== undefined && (a.build?.supersedes ?? []).includes(b.build.owner);
	const reaches = (from: ConfiguredCape, to: ConfiguredCape, seen: ConfiguredCape[] = []): boolean =>
		providing.some((next) => supersedes(from, next) && (next === to || (!seen.includes(next) && reaches(next, to, [...seen, next]))));
	const cyclic = providing.filter((cape) => reaches(cape, cape));
	if (cyclic.length > 0) return { live: providing, dropped: [], cyclic };
	const dropped = providing.filter((cape) => providing.some((other) => supersedes(other, cape)));
	return { live: providing.filter((cape) => !dropped.includes(cape)), dropped, cyclic };
}
