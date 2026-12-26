/**
 * Shares out a week's services. Pure logic, no database.
 *
 * Never broken: a person only gets services they may do, on days they are here, one at a time, and no more
 * turns than their weekly limit (unless `allowExtra`). Within that it fills as many turns as possible, then
 * improves the plan by weighing: an even share for everyone, people's top three, different services over the
 * week, not two on one day, and not the same service week after week.
 */
export type RosterSlot = {
  id: string; service: string; date: string;
  start: number | null; end: number | null;   // minutes after midnight; null when the time isn't set
  member: string | null;                       // already decided: kept as it is
  notFor?: string[];                           // people who said they can't do this turn
};
export type RosterPerson = {
  id: string; max: number;
  fixedMax: boolean;                           // the manager set this limit for them, so never go above it
  cannot: string[]; prefs: string[];           // service ids; prefs in order, best first
  away: { from: string; to: string | null }[];
  recent: Record<string, number>;              // turns per service over the last few weeks
};

const LOAD = 30, SAME_DAY = 25, REPEAT = 8, RECENT_SAME = 2, RECENT_LOAD = 4, EXTRA = 1000;
const PREF = [15, 10, 6];

export function isAway(p: Pick<RosterPerson, "away">, date: string): boolean {
  return p.away.some((a) => a.from <= date && (a.to === null || date <= a.to));
}

export function clash(a: Pick<RosterSlot, "date" | "start" | "end">, b: Pick<RosterSlot, "date" | "start" | "end">): boolean {
  return a.date === b.date && a.start !== null && b.start !== null && a.start < b.end! && b.start < a.end!;
}

/** Small steady number that differs by week, so ties don't always go to the same person. */
function jitter(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

export function assignWeek(people: RosterPerson[], slots: RosterSlot[], opts: { seed: string; allowExtra: boolean }): Map<string, string> {
  const who = new Map(people.map((p) => [p.id, p]));
  const has = new Map<string, RosterSlot[]>(people.map((p) => [p.id, []]));
  const result = new Map<string, string>();
  const todo: RosterSlot[] = [];
  for (const s of slots) {
    if (!s.member) todo.push(s);
    else has.get(s.member)?.push(s);
  }
  const recentShare = (p: RosterPerson) => Object.values(p.recent).reduce((a, b) => a + b, 0) / Math.max(1, p.max);
  const avgRecent = people.reduce((t, p) => t + recentShare(p), 0) / Math.max(1, people.length);

  const mayDo = (p: RosterPerson, s: RosterSlot) => p.max > 0 && !p.cannot.includes(s.service) && !isAway(p, s.date) && !s.notFor?.includes(p.id);
  const fits = (p: RosterPerson, s: RosterSlot, list: RosterSlot[], extra: boolean) =>
    mayDo(p, s) && (list.length < p.max || (extra && !p.fixedMax)) &&
    !list.some((x) => clash(x, s) || (x.service === s.service && x.date === s.date));

  const cost = (p: RosterPerson, list: RosterSlot[]) => {
    const n = list.length;
    let c = (LOAD * n * n) / Math.max(1, p.max) + RECENT_LOAD * n * (recentShare(p) - avgRecent);
    if (n > p.max) c += EXTRA * (n - p.max) ** 2;
    const seen = new Map<string, number>(), days = new Map<string, number>();
    for (const s of list) {
      const rank = p.prefs.indexOf(s.service);
      c -= PREF[rank] ?? 0;
      if (rank < 0) c += RECENT_SAME * Math.min(4, p.recent[s.service] ?? 0);
      c += REPEAT * (seen.get(s.service) ?? 0);
      c += SAME_DAY * (days.get(s.date) ?? 0);
      seen.set(s.service, (seen.get(s.service) ?? 0) + 1);
      days.set(s.date, (days.get(s.date) ?? 0) + 1);
      c += jitter(`${opts.seed}|${p.id}|${s.service}|${s.date}`);
    }
    return c;
  };
  const without = (list: RosterSlot[], s: RosterSlot) => list.filter((x) => x !== s);
  const give = (s: RosterSlot, id: string) => { result.set(s.id, id); has.get(id)!.push(s); };
  const take = (s: RosterSlot) => { const id = result.get(s.id)!; result.delete(s.id); has.set(id, without(has.get(id)!, s)); return id; };

  /** Finds someone for a turn, moving other turns between people when that is the only way. */
  const fill = (s: RosterSlot, tried: Set<string>, extra: boolean): boolean => {
    tried.add(s.id);
    const added = (p: RosterPerson) => cost(p, [...has.get(p.id)!, s]) - cost(p, has.get(p.id)!);
    const free = people.filter((p) => fits(p, s, has.get(p.id)!, extra)).sort((a, b) => added(a) - added(b));
    if (free.length) { give(s, free[0].id); return true; }
    for (const p of people) {
      if (!mayDo(p, s)) continue;
      for (const t of has.get(p.id)!.filter((x) => result.has(x.id) && !tried.has(x.id))) {
        if (!fits(p, s, without(has.get(p.id)!, t), extra)) continue;
        take(t); give(s, p.id);
        if (fill(t, tried, extra)) return true;
        take(s); give(t, p.id);
      }
    }
    return false;
  };

  // Hardest to fill first.
  const choices = new Map(todo.map((s) => [s.id, people.filter((p) => mayDo(p, s)).length]));
  todo.sort((a, b) => choices.get(a.id)! - choices.get(b.id)! || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const s of todo) fill(s, new Set(), false);

  const improve = (extra: boolean) => {
    for (let pass = 0; pass < 40; pass++) {
      let better = false;
      for (const s of todo) {
        if (!result.has(s.id)) continue;
        // Hand it to someone else.
        for (const q of people) {
          const p = who.get(result.get(s.id)!)!;
          if (q === p || !fits(q, s, has.get(q.id)!, extra)) continue;
          const before = cost(p, has.get(p.id)!) + cost(q, has.get(q.id)!);
          const after = cost(p, without(has.get(p.id)!, s)) + cost(q, [...has.get(q.id)!, s]);
          if (after < before - 1e-6) { take(s); give(s, q.id); better = true; }
        }
        // Swap two turns.
        for (const t of todo) {
          if (!result.has(t.id)) continue;
          const p = who.get(result.get(s.id)!)!, q = who.get(result.get(t.id)!)!;
          if (p === q) continue;
          const pl = without(has.get(p.id)!, s), ql = without(has.get(q.id)!, t);
          if (!fits(p, t, pl, extra) || !fits(q, s, ql, extra)) continue;
          const before = cost(p, has.get(p.id)!) + cost(q, has.get(q.id)!);
          if (cost(p, [...pl, t]) + cost(q, [...ql, s]) < before - 1e-6) { take(s); take(t); give(s, q.id); give(t, p.id); better = true; }
        }
      }
      if (!better) break;
    }
  };
  improve(false);
  if (opts.allowExtra) {
    const left = todo.filter((s) => !result.has(s.id));
    for (const s of left) fill(s, new Set(), true);
    if (left.length) improve(true);
  }
  return result;
}
