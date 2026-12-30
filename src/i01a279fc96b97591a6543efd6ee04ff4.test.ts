// open-items
import assert from "node:assert/strict";
import { test } from "node:test";
import { i01a279fc96b97591a6543efd6ee04ff4 as openItems, bodyOffset, describeOpen } from "./i01a279fc96b97591a6543efd6ee04ff4.ts";

test("a body with no task items has nothing open and nothing counted", () => {
	assert.deepEqual(openItems("# Plan\n\nJust prose.\n\n- a plain list item\n- [link](x.md)\n"), { open: [], sections: [], checked: 0, total: 0 });
	assert.deepEqual(openItems(""), { open: [], sections: [], checked: 0, total: 0 });
});

test("[x] and [X] are checked, [ ] is open, with - or *, indented or not", () => {
	const items = openItems(["- [x] one", "- [X] two", "* [ ] three", "  - [ ] nested four", "    * [x] deeper five", "\t- [ ] tabbed six"].join("\n"));
	assert.deepEqual(
		items.open.map((item) => [item.line, item.text]),
		[
			[3, "three"],
			[4, "nested four"],
			[6, "tabbed six"],
		],
	);
	assert.deepEqual([items.checked, items.total], [3, 6]);
});

test("items in fenced code blocks are ignored, headings in them too", () => {
	const body = ["- [ ] real", "```md", "- [ ] in code", "## Not a section", "```", "~~~~", "- [x] tilde code", "~~~~", "  ```", "  - [ ] indented fence", "  ```", "- [x] after"].join("\n");
	const items = openItems(body);
	assert.deepEqual(items.open, [{ line: 1, text: "real", section: [] }]);
	assert.deepEqual(items.sections, [{ section: [], checked: 1, total: 2 }]);
});

test("a fence closes only on its own marker, at least as long", () => {
	const items = openItems(["````", "```", "- [ ] still code", "~~~", "````", "- [ ] out"].join("\n"));
	assert.deepEqual(items.open.map((item) => item.text), ["out"]);
});

test("items under ## and ### carry their section paths, and items before the first heading or under the title have none", () => {
	const body = [
		"- [ ] before any heading",
		"# Title",
		"- [x] under the title",
		"## Build",
		"- [ ] code it",
		"### Tests",
		"- [ ] write them",
		"- [x] run them",
		"#### Detail",
		"- [ ] still under Tests",
		"## Ship",
		"- [x] land",
		"### Alone",
		"- [ ] under Ship",
	].join("\n");
	const items = openItems(body);
	assert.deepEqual(
		items.open.map((item) => [item.line, item.section]),
		[
			[1, []],
			[5, ["Build"]],
			[7, ["Build", "Tests"]],
			[10, ["Build", "Tests"]],
			[14, ["Ship", "Alone"]],
		],
	);
	assert.deepEqual(items.sections, [
		{ section: [], checked: 1, total: 2 },
		{ section: ["Build"], checked: 0, total: 1 },
		{ section: ["Build", "Tests"], checked: 1, total: 3 },
		{ section: ["Ship"], checked: 1, total: 1 },
		{ section: ["Ship", "Alone"], checked: 0, total: 1 },
	]);
});

test("a ### before any ## stands alone, and a # title resets the path", () => {
	const items = openItems(["### Loose", "- [ ] a", "## Group", "# Next title", "- [ ] b"].join("\n"));
	assert.deepEqual(items.open.map((item) => item.section), [["Loose"], []]);
});

test("mixed: prose beside grouped and ungrouped items, all counted", () => {
	const body = ["# Plan", "", "Some notes.", "- [x] loose done", "- [ ] loose open", "", "## Build", "Prose here.", "- [x] built", "", "## Docs", "- [X] written"].join("\n");
	const items = openItems(body);
	assert.deepEqual([items.checked, items.total, items.open.length], [3, 4, 1]);
	assert.deepEqual(items.open[0], { line: 5, text: "loose open", section: [] });
	assert.deepEqual(items.sections.map((each) => [each.section.join("/"), `${each.checked}/${each.total}`]), [
		["", "1/2"],
		["Build", "1/1"],
		["Docs", "1/1"],
	]);
});

test("describeOpen groups open items under their headings with checked/total, parents shown", () => {
	const items = openItems(["- [ ] top", "## Build", "### Tests", "- [x] one", "- [ ] two"].join("\n"));
	assert.equal(describeOpen(items, 4), ["(no section) 0/1", "  - [ ] top (line 5)", "  ## Build", "    ### Tests 1/2", "      - [ ] two (line 9)"].join("\n"));
});

test("bodyOffset counts the file lines before the body", () => {
	assert.equal(bodyOffset("---\nkind: plan\n---\n# T\n- [ ] a\n", "# T\n- [ ] a\n"), 3);
	assert.equal(bodyOffset("other", "body"), 0);
});
