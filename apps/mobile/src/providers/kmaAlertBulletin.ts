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
type Hazard = "호우" | "폭염";
type Severity = "주의보" | "경보" | "중대경보";
type HazardState = Map<Hazard, OfficialSpecialAlert>;
type Command = {
  hazard: Hazard; severity: Severity; action: "발표" | "변경" | "해제";
  area?: string; scope: KmaAreaScope; published: number; effective: number; sequence: number; order: number;
};

const typeOf = (hazard: Hazard) => hazard === "호우" ? "heavy-rain" : "heatwave";
const cleanText = (value: string) => value.replace(/<br\s*\/?\s*>/giu, "\n").replace(/\r/gu, "");
const makeAlert = (hazard: Hazard, severity: Severity, area: string, rawStatus: string): OfficialSpecialAlert => ({
  source: "kma",
  active: true,
  type: typeOf(hazard),
  level: severity === "중대경보" ? "critical" : severity === "경보" ? "warning" : "advisory",
  title: hazard + severity,
  reason: area,
  regionName: area,
  rawStatus,
});
function parseAreas(text: string, location: WeatherLocationPreset) {
  const areas = splitAreas(text.replace(/\s+/gu, " ").trim().replace(/[.]$/u, ""));
  let unresolved = !areas.length;
  const area = areas.find(candidate => {
    const scope = matchKmaBulletinArea(candidate, location);
    if (scope === "unknown") unresolved = true;
    return scope === "in";
  });
  return { area, scope: area ? "in" : unresolved ? "unknown" : "out" } as const;
}
function readSnapshot(text: string | undefined, location: WeatherLocationPreset) {
  const state: HazardState = new Map();
  const unresolved = new Set<Hazard>();
  const sections = cleanText(text ?? "").split(/(?:^|\s)[o○●]\s*(?=[가-힣])/u);
  for (const section of sections) {
    const match = section.trim().match(/^(호우|폭염)\s*(중대\s*경보|경보|주의보)\s*[:：]\s*([\s\S]+)$/u);
    if (!match) continue;
    const [, name, rawSeverity, description] = match;
    const hazard = name as Hazard;
    const severity = rawSeverity.replace(/\s+/gu, "") as Severity;
    if (severity === "중대경보" && hazard !== "폭염") continue;
    const { area, scope } = parseAreas(description.split(/\n\s*\n/u)[0], location);
    const alert = area && makeAlert(hazard, severity, area, "getPwnStatus");
    const rank = (level?: OfficialSpecialAlert["level"]) => level === "critical" ? 3 : level === "warning" ? 2 : level === "advisory" ? 1 : 0;
    if (alert && rank(alert.level) > rank(state.get(hazard)?.level)) state.set(hazard, alert);
    if (scope === "unknown") unresolved.add(hazard);
  }
  return { state, unresolved };
}

// The detail endpoint's t2 and t3 pair by action number, not by bulletin t5.
const numberedAction = /(?:^|\s)\((\d{1,3})\)\s*(?=[가-힣][가-힣\s]{0,32}[:：])/gu;
function actionLines(value: string | undefined) {
  const text = cleanText(value ?? "").trim();
  const marks = [...text.matchAll(numberedAction)];
  if (!marks.length) return text ? [[0, text] as const] : [];
  return marks.map((mark, i) => [
    Number(mark[1]),
    text.slice(mark.index + mark[0].length, marks[i + 1]?.index ?? text.length).trim(),
  ] as const);
}
function readAction(value: string) {
  const line = value.match(/^(호우|폭염)\s*(중대\s*경보|경보|주의보)\s*(변경\s*발표|발표|변경|해제)\s*[:：]\s*([\s\S]+)$/u);
  if (!line) return undefined;
  const hazard = line[1] as Hazard;
  const severity = line[2].replace(/\s+/gu, "") as Severity;
  if (hazard === "호우" && severity === "중대경보") return undefined;
  const action = line[3].replace(/\s+/gu, "") === "변경발표" ? "변경" : line[3] as Command["action"];
  return { hazard, severity, action, body: line[4] };
}
function parsePrintedKst(value: string) {
  // Only exact single timestamps in the official Korean format. Never use
  // t5/tmEf as a fallback for missing, duplicate or approximate action times.
  const match = value.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2})시\s*(\d{1,2})분\s*$/u);
  return match ? parseKst(match.slice(1).map(part => part.padStart(2, "0")).join("")) : NaN;
}
function readCommands(rows: Record<string, unknown>[], location: WeatherLocationPreset, read: RecordReader, now: number, oldest: number) {
  const result: Command[] = [];
  for (const row of rows) {
    // Local-office reports do not own the national snapshot. Do not let their
    // local clear override a different office's or the national status.
    if (read(row, ["stnId"]) !== "108") continue;
    const published = parseKst(read(row, ["tmFc"]));
    if (!(published <= now && published >= oldest)) continue;
    const sequence = Number(read(row, ["tmSeq"]) ?? 0);
    const areaLines = actionLines(read(row, ["t2"]));
    const timeLines = actionLines(read(row, ["t3"]));
    for (const [order, line] of areaLines) {
      const command = readAction(line);
      if (!command) continue;
      const { area, scope } = parseAreas(command.body, location);
      const times = timeLines.filter(([index]) => index === order);
      const timing = times.length === 1 ? readAction(times[0][1]) : undefined;
      const effective = timing && areaLines.filter(([index]) => index === order).length === 1
        && timing.hazard === command.hazard && timing.severity === command.severity && timing.action === command.action
        ? parsePrintedKst(timing.body) : NaN;
      result.push({ ...command, area, scope, published, effective, sequence, order });
    }
  }
  const byNoticeSlot = new Map<string, Command[]>();
  for (const command of result) {
    const key = `${command.published}/${command.sequence}/${command.order}`;
    byNoticeSlot.set(key, [...byNoticeSlot.get(key) ?? [], command]);
  }
  return [...byNoticeSlot.values()].flatMap(commands => {
    const first = commands[0];
    return commands.every(command => command.hazard === first.hazard && command.severity === first.severity
      && command.action === first.action && command.scope === first.scope && Object.is(command.effective, first.effective))
      ? [first]
      : commands.map(command => ({ ...command, effective: NaN }));
  }).filter(command => command.scope !== "out").sort((a, b) => a.effective - b.effective || a.published - b.published || a.sequence - b.sequence || a.order - b.order);
}
function applyCommand(state: HazardState, command: Command) {
  const { hazard, severity, action, area, effective, published } = command;
  if (action === "해제") {
    // A release of the old grade must not also erase a replacement grade.
    if (state.get(hazard)?.title === hazard + severity) state.delete(hazard);
  } else if (area) {
    const prior = state.get(hazard);
    const issuedAt = action === "발표" ? new Date(published).toISOString()
      : prior?.title === hazard + severity ? prior.issuedAt : undefined;
    state.set(hazard, {
      ...makeAlert(hazard, severity, area, "getWthrWrnMsg"),
      ...(issuedAt ? { issuedAt } : {}),
      effectiveAt: new Date(effective).toISOString(),
    });
  }
}

/** Undefined means this is not the bulletin schema, so the structured path may run. */
export function normalizeKmaBulletin(
  records: Record<string, unknown>[],
  location: WeatherLocationPreset,
  read: RecordReader,
  now: number,
  detailRows: Record<string, unknown>[] = [],
): KmaBulletinResult | undefined {
  const bulletins = records.filter(record => Object.keys(record).some(key => bulletinKeys.has(key.toLowerCase()))
    && (read(record, ["stnId"]) ?? "108") === "108");
  if (!bulletins.length) return undefined;
  const oldest = now - 7 * 86_400_000;
  const snapshots = bulletins.map(record => ({
    text: read(record, ["t6"]),
    published: parseKst(read(record, ["tmFc"])),
    effective: parseKst(read(record, ["tmEf"])),
    sequence: Number(read(record, ["tmSeq"]) ?? 0),
  }));
  const sortNewest = (a: typeof snapshots[number], b: typeof snapshots[number]) =>
    b.published - a.published || b.sequence - a.sequence || b.effective - a.effective;
  const announced = snapshots.filter(item => item.published <= now && item.published >= oldest).sort(sortNewest);
  const latest = announced.find(item => item.effective <= now);
  const uncertain = snapshots.some(item => item.text
    && (!Number.isFinite(item.published) || !Number.isFinite(item.effective))
    && !(item.published > now || item.effective > now || item.published < oldest
      || (latest && item.published < latest.published)));
  if (uncertain) return { alerts: [], unavailable: true };

  const { state, unresolved } = readSnapshot(latest?.text, location);
  const commands = readCommands(detailRows, location, read, now, oldest);
  const comparePublication = (command: Command) => !latest ? 1
    : command.published - latest.published || command.sequence - latest.sequence;
  const newer = (command: Command) => comparePublication(command) > 0
    || !!latest && comparePublication(command) === 0 && command.effective > latest.effective;
  const known = commands.filter(command => command.scope === "in" && Number.isFinite(command.effective));
  const provenance: HazardState = new Map();
  for (const command of known) {
    if (command.effective <= now && !newer(command)) applyCommand(provenance, command);
  }
  for (const [hazard, alert] of state) {
    const exact = provenance.get(hazard);
    if (exact && exact.title === alert.title) state.set(hazard, { ...alert, issuedAt: exact.issuedAt, effectiveAt: exact.effectiveAt });
  }
  const verifiedCurrent = new Map<Hazard, number>();
  for (const command of known) {
    if (command.effective <= now && newer(command)) {
      applyCommand(state, command);
      unresolved.delete(command.hazard);
      verifiedCurrent.set(command.hazard, Math.max(command.published, verifiedCurrent.get(command.hazard) ?? 0));
    }
  }

  // A future nationwide snapshot only projects the aggregate. If its local
  // outcome differs, require an exact scoped command (including a proved
  // future action) rather than either showing an unverified old alert or
  // asserting an early issue/release. Unrelated regional/hazard states survive.
  const pending = announced.find(item => item.effective > now && (!latest || sortNewest(item, latest) < 0));
  if (pending) {
    const projected = readSnapshot(pending.text, location);
    const scheduled = new Map(state);
    for (const command of known) {
      if (newer(command) && command.effective > now && command.effective <= pending.effective && command.published <= pending.published) {
        applyCommand(scheduled, command);
      }
    }
    for (const hazard of ["호우", "폭염"] as const) {
      if ((verifiedCurrent.get(hazard) ?? 0) > pending.published) continue;
      if (projected.unresolved.has(hazard) || scheduled.get(hazard)?.title !== projected.state.get(hazard)?.title) {
        state.delete(hazard);
        unresolved.add(hazard);
      }
    }
  }
  for (const command of commands) {
    if (comparePublication(command) >= 0 && (!Number.isFinite(command.effective) || command.scope === "unknown")
      && !(command.effective > now) && command.published >= (verifiedCurrent.get(command.hazard) ?? 0)) {
      state.delete(command.hazard);
      unresolved.add(command.hazard);
    }
  }
  return { alerts: [...state.values()], ...(unresolved.size ? { unavailable: true } : {}) };
}
