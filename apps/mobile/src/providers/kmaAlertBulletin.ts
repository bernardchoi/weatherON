import type { OfficialSpecialAlert } from "./weatherProvider";
import type { WeatherLocationPreset } from "./weatherLocations";
import { canonicalRegion, matchKmaExcludedZone, matchKmaNamedZone, matchKmaWholeArea, readKmaAdministrativeArea, type KmaAreaScope } from "./kmaAlertZones";

type RecordReader = (record: Record<string, unknown>, keys: string[]) => string | undefined;
const bulletinKeys = new Set(["t6", "t7", "tmef"]);

function parseKst(value?: string): number {
  const parts = value?.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/u);
  if (!parts) return NaN;
  const [, y, m, d, h, min] = parts;
  const iso = `${y}-${m}-${d}T${h}:${min}:00`;
  const time = Date.parse(`${iso}+09:00`);
  return Number.isFinite(time) && new Date(time + 9 * 3_600_000).toISOString().startsWith(iso) ? time : NaN;
}

function splitAreas(value: string): string[] {
  let depth = 0;
  let part = "";
  const parts: string[] = [];
  for (const char of value) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth < 0) return [];
    if (depth === 0 && /[,，]/u.test(char)) {
      parts.push(part.trim());
      part = "";
    } else part += char;
  }
  return depth === 0 ? [...parts, part.trim()].filter(Boolean) : [];
}

export function matchKmaBulletinArea(area: string, location: WeatherLocationPreset): KmaAreaScope {
  const address = readKmaAdministrativeArea(location.kmaAdministrativeArea ?? location.locationName)?.split(" ") ?? [];
  const visit = (label: string, outer?: string, depth = 0): KmaAreaScope => {
    if (depth > 2) return "out";
    const special = matchKmaNamedZone(label, address, outer);
    if (special !== undefined) return special;
    const group = label.match(/^([가-힣]+)\s*(?:\((.*)\))?$/u);
    if (!group) return "out";
    const [, parent, contents] = group;
    if (!contents) return matchKmaWholeArea(parent, address, outer);
    // Nested scope must belong to its stated parent, not merely contain a matching name.
    if (outer && matchKmaWholeArea(parent, address, outer, true) !== "in") return "out";
    const key = parent === "제주시" ? parent : canonicalRegion(parent);
    const children = splitAreas(contents);
    if (!children.length) return "out";
    if (children.length === 1) {
      const exclusion = children[0].match(/^([가-힣\s.·]+?)\s*제외$/u);
      if (exclusion) return matchKmaExcludedZone(key, exclusion[1], address);
    }
    if (children.some(child => /제외/u.test(child) && !child.includes("("))) return "out";
    let unresolved = false;
    for (const child of children) {
      const scope = visit(child, key, depth + 1);
      if (scope === "in") return scope;
      if (scope === "unknown") unresolved = true;
    }
    return unresolved ? "unknown" : "out";
  };
  return visit(area);
}

export function matchesKmaBulletinArea(area: string, location: WeatherLocationPreset): boolean {
  return matchKmaBulletinArea(area, location) === "in";
}

type KmaBulletinResult = { alerts: OfficialSpecialAlert[]; unavailable?: true };

/** Undefined means this is not the bulletin schema, so the structured path may run. */
export function normalizeKmaBulletin(
  records: Record<string, unknown>[],
  location: WeatherLocationPreset,
  read: RecordReader,
  now: number,
): KmaBulletinResult | undefined {
  const bulletins = records.filter(record => Object.keys(record).some(key => bulletinKeys.has(key.toLowerCase())));
  if (!bulletins.length) return undefined;
  const oldest = now - 7 * 86_400_000;
  const snapshots = bulletins.map(record => ({
    text: read(record, ["t6"]),
    published: parseKst(read(record, ["tmFc"])),
    effective: parseKst(read(record, ["tmEf"])),
    sequence: Number(read(record, ["tmSeq"]) ?? 0),
  }));
  const effective = snapshots
    .filter(item => item.published <= now && item.effective <= now && item.published >= oldest)
    .sort((a, b) => b.published - a.published || b.sequence - a.sequence || b.effective - a.effective);
  // Each t6 is a full snapshot. Never resurrect older alerts once superseded,
  // and never treat t7 (preliminary) or other notes as active.
  const latest = effective[0];
  // Nonempty t6 cannot confirm a clear if the snapshot may be current but a
  // required time is unreadable. Only disregard provably old or future rows.
  const uncertain = snapshots.some(item => item.text
    && (!Number.isFinite(item.published) || !Number.isFinite(item.effective))
    && !(item.published > now || item.effective > now || item.published < oldest
      || (latest && item.published < latest.published)));
  if (uncertain) return { alerts: [], unavailable: true };
  if (!latest?.text) return { alerts: [] };
  const text = latest.text.replace(/<br\s*\/?\s*>/giu, "\n").replace(/\r/gu, "");
  const alerts: OfficialSpecialAlert[] = [];
  let unresolved = false;
  const sections = text.split(/(?:^|\s)[o○●]\s*(?=[가-힣])/u);
  for (const section of sections) {
    const match = section.trim().match(/^(호우|폭염)\s*(중대\s*경보|경보|주의보)\s*[:：]\s*([\s\S]+)$/u);
    if (!match) continue;
    const [, hazard, rawSeverity, description] = match;
    const severity = rawSeverity.replace(/\s+/gu, "");
    if (severity === "중대경보" && hazard !== "폭염") continue;
    // Stop at non-bulletin paragraphs, and allow whitespace in wrapped lists.
    const areas = splitAreas(description.split(/\n\s*\n/u)[0].replace(/\s+/gu, " ").trim().replace(/[.]$/u, ""));
    let sectionUnresolved = false;
    const area = areas.find(candidate => {
      const scope = matchKmaBulletinArea(candidate, location);
      if (scope === "unknown") sectionUnresolved = true;
      return scope === "in";
    });
    if (!area) {
      unresolved ||= sectionUnresolved;
      continue;
    }
    alerts.push({
      source: "kma",
      active: true,
      type: hazard === "호우" ? "heavy-rain" : "heatwave",
      level: severity === "중대경보" ? "critical" : severity === "경보" ? "warning" : "advisory",
      title: `${hazard}${severity}`,
      reason: area,
      regionName: area,
      issuedAt: new Date(latest.published).toISOString(),
      effectiveAt: new Date(latest.effective).toISOString(),
      rawStatus: "getPwnStatus",
    });
  }
  return { alerts, ...(unresolved ? { unavailable: true } : {}) };
}
