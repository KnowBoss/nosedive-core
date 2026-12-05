const GATE = /^pass --([a-z0-9][a-z0-9-]*) <([a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*)?)>(?= |$)/;
// +before <sect> <kind>, for any sect (hook-gate-marker); the plain `before crud <kind>` is read for one release, for sect crud alone.
const HOOK = /^\+(before|after) ([a-z0-9][a-z0-9-]*) ([a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*)?)$/;
const LEGACY_HOOK = /^(before|after) (crud) ([a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*)?)$/;

/**
 * `kind` is undefined when the usage takes any doc, as `<quid>`; else it is spelled as crud takes a kind: bare for the declaring cape's own.
 * A hook gate, `+before <sect> <kind>` or `+after <sect> <kind>` for any sect, says `when` (see crud-gates, hook-gate-marker); the plain
 * `before crud <kind>` and `after crud <kind>` are read too, for one release.
 */
export function i01a14fb092177d36a478d40a47166c97(usage: string): { sect: string; kind: string | undefined; when?: "before" | "after" } | undefined {
	const hook = HOOK.exec(usage) ?? LEGACY_HOOK.exec(usage);
	if (hook) return { sect: hook[2]!, kind: hook[3], when: hook[1] as "before" | "after" };
	const match = GATE.exec(usage);
	if (!match) return undefined;
	return { sect: match[1]!, kind: match[2] === "quid" ? undefined : match[2] };
}
