#!/usr/bin/env node
// Checks a pull request's commits as the pre-push hook checks a push, with core's exported checkCommitSubjects, for the reusable
// Commit Subjects workflow. It runs in the hero: BASE and HEAD are the range, BRANCH the pull request's head branch. It imports a built
// core, dist/core.js beside this script, or the module NOSEDIVE_CORE_MODULE names; it never runs a nosedive command.
// @see kb/01a2a450-1872-76bf-a654-2f99885777f8.md
import { pathToFileURL } from "node:url";

const { BASE, HEAD, BRANCH, NOSEDIVE_CORE_MODULE } = process.env;
if (!BASE || !HEAD) {
	console.error("check-commit-subjects: set BASE and HEAD to the range's revisions, and BRANCH to its branch");
	process.exit(2);
}
const core = await import(NOSEDIVE_CORE_MODULE ? pathToFileURL(NOSEDIVE_CORE_MODULE).href : new URL("../dist/core.js", import.meta.url).href);
const range = `${BASE}..${HEAD}`;
try {
	const verdict = await core.checkCommitSubjects({ dir: process.cwd(), base: BASE, head: HEAD, ...(BRANCH ? { branch: BRANCH } : {}), core });
	if (verdict.refusals.length > 0) {
		console.error(verdict.refusals.join("\n"));
		process.exit(1);
	}
	const counted = `${verdict.commits} commit${verdict.commits === 1 ? "" : "s"} in ${range}`;
	console.log(verdict.mode === "mechanical" ? `${counted} pass the mechanical commit-subjects check: ${verdict.why}.` : `${counted} pass: the mechanical check is off here (${verdict.why}), so only crud: subjects were checked.`);
} catch (error) {
	console.error(`check-commit-subjects: ${error instanceof Error ? error.message : String(error)}`);
	process.exit(1);
}
