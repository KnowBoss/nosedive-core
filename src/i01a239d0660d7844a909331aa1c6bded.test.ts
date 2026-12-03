// packaged-repos
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { findPackagedRepo, packagedReposDir, i01a239d0660d7844a909331aa1c6bded as packagedRepos } from "./i01a239d0660d7844a909331aa1c6bded.ts";
import { tempDir } from "../test/harness.ts";

const WORK = "01a15ba8-0bff-7ce3-83dc-e08af3633e26";
const doc = (id: string, name: string, meta: string, kind = "repo") => `---\nkind: ${kind}\nid: ${id}\nname: ${name}\nmeta:\n${meta}---\n\n# ${name}\n`;

/** A package as npm unpacks it: dist/core.js, and repos/ beside dist/. */
function aPackage(): { url: string; repos: string } {
	const dir = tempDir("packaged-repos");
	mkdirSync(join(dir, "dist"));
	writeFileSync(join(dir, "dist", "core.js"), "");
	const repos = join(dir, "repos");
	mkdirSync(repos);
	writeFileSync(join(repos, `${WORK}.md`), doc(WORK, "nosedive-work", `  trunk: main\n  commit: ${"a".repeat(40)}\n  remotes:\n    origin: https://github.com/KnowBoss/nosedive-work.git\n`));
	writeFileSync(join(repos, "01a15ba8-0bff-7ce3-83dc-e08af3633e27.md"), doc("01a15ba8-0bff-7ce3-83dc-e08af3633e27", "unpinned", "  trunk: main\n"));
	writeFileSync(join(repos, "01a15ba8-0bff-7ce3-83dc-e08af3633e28.md"), doc("01a15ba8-0bff-7ce3-83dc-e08af3633e28", "a-memo", `  commit: ${"b".repeat(40)}\n`, "memo"));
	return { url: pathToFileURL(join(dir, "dist", "core.js")).href, repos };
}

test("lists the pinned repo docs in repos/ beside the built core, finding one by id or name; unpinned docs and other kinds are none", () => {
	const { url, repos } = aPackage();
	assert.equal(packagedReposDir({ url }), repos);
	const work = { id: WORK, name: "nosedive-work", path: join(repos, `${WORK}.md`), commit: "a".repeat(40) };
	assert.deepEqual(packagedRepos({ url }), [work]);
	assert.deepEqual(findPackagedRepo({ url }, "nosedive-work"), work);
	assert.deepEqual(findPackagedRepo({ url }, WORK.toUpperCase()), work);
	assert.equal(findPackagedRepo({ url }, "unpinned"), undefined);
});

test("a core with no built file, or one with no repos/, has no packaged repos; NOSEDIVE_PACKAGED_REPOS names the directory in their place", () => {
	assert.deepEqual(packagedRepos({}), []);
	assert.deepEqual(packagedRepos({ url: pathToFileURL(join(tempDir("no-repos"), "dist", "core.js")).href }), []);
	const { repos } = aPackage();
	process.env.NOSEDIVE_PACKAGED_REPOS = repos;
	try {
		assert.deepEqual(packagedRepos({}).map((repo) => repo.name), ["nosedive-work"]);
	} finally {
		delete process.env.NOSEDIVE_PACKAGED_REPOS;
	}
});
