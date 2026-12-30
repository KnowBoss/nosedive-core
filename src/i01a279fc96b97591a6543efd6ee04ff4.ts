// @see kb/01a279fc-96b9-7591-a654-3efd6ee04ff4.md

export type OpenItem = { line: number; text: string; section: string[] };
export type SectionCount = { section: string[]; checked: number; total: number };
export type OpenItems = { open: OpenItem[]; sections: SectionCount[]; checked: number; total: number };

const TASK = /^\s*[-*]\s+\[([ xX])\](?:\s+(.*?))?\s*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

/** The unchecked task items of a doc body, with their lines and section paths, and checked and total counts per section. */
export function i01a279fc96b97591a6543efd6ee04ff4(body: string): OpenItems {
	const open: OpenItem[] = [];
	const counts = new Map<string, SectionCount>();
	let parent: string | undefined;
	let section: string[] = [];
	let fence: string | undefined;
	let checked = 0;
	let total = 0;
	body.split(/\r?\n/).forEach((text, index) => {
		const marker = FENCE.exec(text)?.[1];
		if (fence !== undefined) {
			if (marker && marker[0] === fence[0] && marker.length >= fence.length && text.trim() === marker) fence = undefined;
			return;
		}
		if (marker) {
			fence = marker;
			return;
		}
		const heading = HEADING.exec(text);
		if (heading) {
			const level = heading[1]!.length;
			const title = heading[2]!.trim();
			if (level === 1) [parent, section] = [undefined, []];
			else if (level === 2) [parent, section] = [title, [title]];
			else if (level === 3) section = parent === undefined ? [title] : [parent, title];
			return;
		}
		const task = TASK.exec(text);
		if (!task) return;
		const key = JSON.stringify(section);
		const count = counts.get(key) ?? { section: [...section], checked: 0, total: 0 };
		counts.set(key, count);
		count.total += 1;
		total += 1;
		if (task[1] === " ") open.push({ line: index + 1, text: task[2] ?? "", section: [...section] });
		else {
			count.checked += 1;
			checked += 1;
		}
	});
	return { open, sections: [...counts.values()], checked, total };
}

/**
 * The open items grouped under their headings, each heading with its `checked/total`, one indented line per item naming its line;
 * `offset` is added to each line, as the count of the file's lines before the body.
 */
export function describeOpen(items: OpenItems, offset = 0): string {
	const lines: string[] = [];
	const shown = new Set<string>();
	const head = (path: string[]) => {
		const key = JSON.stringify(path);
		if (shown.has(key)) return;
		if (path.length > 1) head(path.slice(0, -1));
		shown.add(key);
		const own = items.sections.find((each) => JSON.stringify(each.section) === key);
		const title = path.length === 0 ? "(no section)" : `${"#".repeat(path.length + 1)} ${path.at(-1)}`;
		lines.push(`${"  ".repeat(path.length)}${title}${own ? ` ${own.checked}/${own.total}` : ""}`);
	};
	for (const item of items.open) {
		head(item.section);
		lines.push(`${"  ".repeat(item.section.length + 1)}- [ ] ${item.text} (line ${item.line + offset})`);
	}
	return lines.join("\n");
}

/** How many of a doc's file lines come before its body, so a body line can be named as the file's. */
export function bodyOffset(text: string, body: string): number {
	if (!text.endsWith(body)) return 0;
	return text.slice(0, text.length - body.length).split(/\r?\n/).length - 1;
}
