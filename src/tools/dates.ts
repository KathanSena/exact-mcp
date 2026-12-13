import { DateTime } from "luxon";
import { ExactError, finish, type ExactResult } from "../core.js";

/**
 * Two independent implementations:
 *  - PRIMARY: luxon (calendar library).
 *  - SECONDARY: pure integer day-number arithmetic (proleptic Gregorian, Hinnant's algorithms)
 *    for calendar maths, and Intl.DateTimeFormat for time-zone offsets.
 */

// ---------- secondary: day-number arithmetic ----------
function daysFromCivil(y: number, m: number, d: number): number {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
function civilFromDays(z: number): [number, number, number] {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return [y + (m <= 2 ? 1 : 0), m, d];
}
function weekdaySun0(days: number): number {
  return (((days + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday (4)
}
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function fmtDays(days: number): string {
  const [y, m, d] = civilFromDays(days);
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}
function parseDate(s: unknown, name: string): { y: number; m: number; d: number; days: number } {
  if (typeof s !== "string") throw new ExactError(`${name} must be an ISO date string (YYYY-MM-DD)`);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) throw new ExactError(`${name} must be YYYY-MM-DD, got "${s}"`);
  const y = +m[1], mo = +m[2], d = +m[3];
  const days = daysFromCivil(y, mo, d);
  if (fmtDays(days) !== `${m[1]}-${m[2]}-${m[3]}`) throw new ExactError(`${name} "${s}" is not a real calendar date`);
  return { y, m: mo, d, days };
}
function daysInMonth(y: number, m: number): number {
  return daysFromCivil(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - daysFromCivil(y, m, 1);
}

// weekend definitions: sets of weekdays (Sun=0..Sat=6) that are NOT business days
const WEEKENDS: Record<string, number[]> = {
  sat_sun: [6, 0],
  fri_sat: [5, 6],
  sun_only: [0],
  none: [],
};

function weekendSet(v: unknown): { key: string; days: number[] } {
  const key = v === undefined || v === null ? "sat_sun" : String(v);
  if (!(key in WEEKENDS)) throw new ExactError(`weekend must be one of: ${Object.keys(WEEKENDS).join(", ")}`);
  return { key, days: WEEKENDS[key] };
}

function holidaySet(v: unknown): { list: string[]; days: Set<number> } {
  if (v === undefined || v === null) return { list: [], days: new Set() };
  if (!Array.isArray(v)) throw new ExactError("holidays must be an array of YYYY-MM-DD strings");
  const days = new Set<number>();
  const list: string[] = [];
  v.forEach((h, i) => {
    const p = parseDate(h, `holidays[${i}]`);
    days.add(p.days);
    list.push(String(h));
  });
  return { list, days };
}

export interface DatesArgs {
  operation: "add_business_days" | "business_days_between" | "add_calendar" | "days_between" | "weekday" | "convert_timezone";
  start?: unknown;
  end?: unknown;
  date?: unknown;
  days?: unknown;
  months?: unknown;
  years?: unknown;
  weekend?: unknown;
  holidays?: unknown;
  datetime?: unknown;
  from_timezone?: unknown;
  to_timezone?: unknown;
  claimed?: unknown;
}

// ---------- time-zone offset via Intl (secondary) ----------
function offsetMinutesIntl(tz: string, utcMs: number): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const parts: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(utcMs))) if (p.type !== "literal") parts[p.type] = parseInt(p.value, 10);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}
function localToUtcIntl(tz: string, localAsUtcMs: number): number {
  const o1 = offsetMinutesIntl(tz, localAsUtcMs);
  let utc = localAsUtcMs - o1 * 60000;
  const o2 = offsetMinutesIntl(tz, utc);
  if (o2 !== o1) utc = localAsUtcMs - o2 * 60000;
  return utc;
}
function fmtOffset(mins: number): string {
  const s = mins < 0 ? "-" : "+";
  const a = Math.abs(mins);
  return `${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
function isoLocalFromMs(ms: number, offMin: number): string {
  const d = new Date(ms + offMin * 60000);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}${fmtOffset(offMin)}`;
}

function validZone(z: unknown, name: string): string {
  if (typeof z !== "string") throw new ExactError(`${name} must be an IANA time zone such as "Europe/London"`);
  if (!DateTime.local().setZone(z).isValid) throw new ExactError(`${name} "${z}" is not a recognised IANA time zone`);
  return z;
}

export function dates(args: DatesArgs): ExactResult {
  const steps: string[] = [];
  const warnings: string[] = [];
  const details: Record<string, string> = {};
  let primary = "";
  let secondary = "";
  let rule = "";
  let unit: string | undefined;

  switch (args.operation) {
    case "add_business_days": {
      const s = parseDate(args.start, "start");
      const n = args.days;
      if (!Number.isInteger(n) || Math.abs(n as number) > 100000) throw new ExactError("days must be an integer");
      const wk = weekendSet(args.weekend);
      const hol = holidaySet(args.holidays);
      const step = (n as number) >= 0 ? 1 : -1;
      // primary (luxon)
      let dt = DateTime.fromISO(args.start as string, { zone: "utc" });
      let left = Math.abs(n as number);
      const isOffP = (d: DateTime) => wk.days.includes(d.weekday % 7) || hol.days.has(Math.floor(d.toMillis() / 86400000));
      while (left > 0) {
        dt = dt.plus({ days: step });
        if (!isOffP(dt)) left--;
      }
      primary = dt.toISODate()!;
      // secondary (day numbers)
      let dn = s.days;
      let l2 = Math.abs(n as number);
      while (l2 > 0) {
        dn += step;
        if (!wk.days.includes(weekdaySun0(dn)) && !hol.days.has(dn)) l2--;
      }
      secondary = fmtDays(dn);
      steps.push(`start ${args.start} (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekdaySun0(s.days)]}); the start day itself is not counted`);
      steps.push(`walk ${step > 0 ? "forward" : "back"} one day at a time, counting only days that are not ${wk.key.replace("_", "/")} weekend or listed holidays (${hol.list.length} holiday(s))`);
      steps.push(`landed on ${primary} (${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekdaySun0(daysFromCivil(+primary.slice(0, 4), +primary.slice(5, 7), +primary.slice(8, 10)))]})`);
      rule = "Business-day convention: the start date is day 0; each counted day must be neither a weekend day nor a listed holiday.";
      unit = "date";
      break;
    }
    case "business_days_between": {
      const s = parseDate(args.start, "start");
      const e = parseDate(args.end, "end");
      const wk = weekendSet(args.weekend);
      const hol = holidaySet(args.holidays);
      const sign = e.days >= s.days ? 1 : -1;
      const lo = Math.min(s.days, e.days);
      const hi = Math.max(s.days, e.days);
      // primary (luxon): count days in (lo, hi]
      let cP = 0;
      let d = DateTime.fromISO(fmtDays(lo), { zone: "utc" });
      for (let k = lo + 1; k <= hi; k++) {
        d = d.plus({ days: 1 });
        const off = wk.days.includes(d.weekday % 7) || hol.days.has(k);
        if (!off) cP++;
      }
      // secondary: closed-form full weeks + remainder
      const total = hi - lo;
      const fullWeeks = Math.floor(total / 7);
      let cS = fullWeeks * (7 - wk.days.length);
      for (let k = lo + 1 + fullWeeks * 7; k <= hi; k++) if (!wk.days.includes(weekdaySun0(k))) cS++;
      for (const h of hol.days) if (h > lo && h <= hi && !wk.days.includes(weekdaySun0(h))) cS--;
      primary = String(sign * cP);
      secondary = String(sign * cS);
      steps.push(`count days after ${fmtDays(lo)} up to and including ${fmtDays(hi)} that are not weekend or listed holidays`);
      steps.push(`${cP} business day(s)${sign < 0 ? " (negative because end is before start)" : ""}`);
      rule = "Counts business days in the half-open interval (start, end]: the start date is excluded, the end date is included. Holidays falling on weekends are not double-counted.";
      unit = "business days";
      break;
    }
    case "add_calendar": {
      const s = parseDate(args.start, "start");
      const years = args.years === undefined ? 0 : args.years;
      const months = args.months === undefined ? 0 : args.months;
      const days = args.days === undefined ? 0 : args.days;
      for (const [v, nm] of [[years, "years"], [months, "months"], [days, "days"]] as const) {
        if (!Number.isInteger(v)) throw new ExactError(`${nm} must be an integer`);
      }
      // primary (luxon): months/years first with end-of-month clamp, then days
      const dt = DateTime.fromISO(args.start as string, { zone: "utc" }).plus({ years: years as number, months: months as number }).plus({ days: days as number });
      primary = dt.toISODate()!;
      // secondary
      const totalMonths = s.y * 12 + (s.m - 1) + (years as number) * 12 + (months as number);
      const ny = Math.floor(totalMonths / 12);
      const nm = ((totalMonths % 12) + 12) % 12 + 1;
      const nd = Math.min(s.d, daysInMonth(ny, nm));
      secondary = fmtDays(daysFromCivil(ny, nm, nd) + (days as number));
      steps.push(`add ${years} year(s) and ${months} month(s) to ${args.start}: keep the day-of-month, clamping to the last day if the target month is shorter`);
      steps.push(`then add ${days} day(s) -> ${primary}`);
      rule = "Calendar addition: years and months first (day-of-month clamped to month end, e.g. Jan 31 + 1 month = Feb 28/29), then days.";
      unit = "date";
      break;
    }
    case "days_between": {
      const s = parseDate(args.start, "start");
      const e = parseDate(args.end, "end");
      primary = String(Math.round(DateTime.fromISO(args.end as string, { zone: "utc" }).diff(DateTime.fromISO(args.start as string, { zone: "utc" }), "days").days));
      secondary = String(e.days - s.days);
      steps.push(`${args.end} minus ${args.start} = ${secondary} calendar day(s) (end minus start; negative if end is earlier)`);
      rule = "Calendar days between two dates, end minus start (add 1 for an inclusive count).";
      unit = "days";
      break;
    }
    case "weekday": {
      const d = parseDate(args.date, "date");
      const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      primary = DateTime.fromISO(args.date as string, { zone: "utc" }).toFormat("cccc");
      secondary = names[weekdaySun0(d.days)];
      steps.push(`${args.date} is a ${secondary}`);
      rule = "Proleptic Gregorian calendar.";
      break;
    }
    case "convert_timezone": {
      const from = validZone(args.from_timezone, "from_timezone");
      const to = validZone(args.to_timezone, "to_timezone");
      const dtStr = args.datetime;
      if (typeof dtStr !== "string") throw new ExactError("datetime must be a local ISO string like 2026-03-08T09:30:00 (no offset)");
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(dtStr.trim());
      if (!m) throw new ExactError("datetime must look like 2026-03-08T09:30:00 (local time in from_timezone, no offset)");
      const localAsUtcMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
      // primary: luxon
      const src = DateTime.fromISO(dtStr.trim(), { zone: from });
      const dst = src.setZone(to);
      primary = dst.toFormat("yyyy-MM-dd'T'HH:mm:ssZZ");
      // secondary: Intl
      const utcMs = localToUtcIntl(from, localAsUtcMs);
      const offTo = offsetMinutesIntl(to, utcMs);
      secondary = isoLocalFromMs(utcMs, offTo);
      // gap / ambiguity detection
      const back = DateTime.fromMillis(utcMs, { zone: from });
      if (back.toFormat("yyyy-MM-dd'T'HH:mm:ss") !== `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}`) {
        warnings.push(`${dtStr} does not exist in ${from} (it falls in a daylight-saving gap); the nearest valid instant was used.`);
      }
      const earlier = DateTime.fromMillis(utcMs - 3600000, { zone: from });
      const later = DateTime.fromMillis(utcMs + 3600000, { zone: from });
      if (earlier.offset !== later.offset && src.isValid && DateTime.fromMillis(utcMs - 3600000, { zone: from }).toFormat("HH:mm") === `${m[4]}:${m[5]}`) {
        warnings.push(`${dtStr} is ambiguous in ${from} (clocks go back); the earlier occurrence was used.`);
      }
      details.utc = DateTime.fromMillis(utcMs, { zone: "utc" }).toFormat("yyyy-MM-dd'T'HH:mm:ss'Z'");
      details.source_offset = src.toFormat("ZZ");
      steps.push(`${dtStr} in ${from} (UTC${src.toFormat("ZZ")}) = ${details.utc}`);
      steps.push(`${details.utc} in ${to} = ${primary}`);
      rule = "Local times are resolved with the IANA time-zone database in force for that date, including daylight-saving rules.";
      unit = "datetime";
      break;
    }
    default:
      throw new ExactError(`unknown operation "${String((args as { operation?: string }).operation)}"`);
  }

  // normalise equivalent offset spellings ("+00:00" vs "Z")
  const norm = (s: string) => s.replace(/Z$/, "+00:00");
  const agree = norm(primary) === norm(secondary);
  const result = finish({
    tool: "dates",
    operation: args.operation,
    value: primary,
    unit,
    details: Object.keys(details).length ? details : undefined,
    steps,
    rule,
    warnings,
    engines: { primary: "luxon", secondary: "integer day numbers + Intl", primaryValue: primary, secondaryValue: secondary, agree },
  });
  if (args.claimed !== undefined && args.claimed !== null) {
    const c = String(args.claimed).trim();
    result.claim = { claimed: c, matches: norm(c) === norm(result.value) };
  }
  return result;
}
