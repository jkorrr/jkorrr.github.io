// A single scheduling decision, using the same units and limits as DeadlineRefill.
// The demo takes summary statistics of the timing histories as inputs.
export const BATCH = 4;
export const WORKERS = 6;
export const OUTSTANDING = 12;
export const HISTORY = 32;

export interface Snapshot {
  ready: number;
  ages: number[];
  period: number;
  p90: number;
  median: number;
  rejected: number;
  untilRequest: number;
  state: "training" | "cold" | "collecting";
}

export function decide(s: Snapshot) {
  const active = s.ages.length;
  const free = Math.min(WORKERS - active, OUTSTANDING - active - s.ready);
  if (free <= 0) return { reason: "full", slots: 0 } as const;
  if (s.state === "collecting" && s.ready < BATCH) {
    return { reason: "collecting", slots: free } as const;
  }
  if (s.state === "cold") {
    return { reason: "cold", slots: s.ready < BATCH ? free : 0 } as const;
  }

  // One prior acceptance keeps the estimate finite even after 32 rejections.
  const p = (HISTORY + 1 - s.rejected) / (HISTORY + 1);
  const retry = s.rejected ? s.median : 0;
  const lead = s.p90 * 1.1 + retry;
  const remaining = s.ages.map(age => lead - age).filter(time => time > 0);
  let covered = Math.floor(s.ready / BATCH);
  let missing = BATCH - s.ready % BATCH;
  // Look past every full batch. Each active group can contribute only once.
  while (Math.ceil(missing / p) <= remaining.length) {
    covered++;
    missing += BATCH;
  }
  const due = s.untilRequest + covered * s.period;
  const slack = due - lead;
  const needed = Math.ceil(missing / p) - remaining.length;
  return {
    reason: slack > 0 ? "wait" : "refill",
    slots: slack > 0 ? 0 : Math.min(free, needed),
    wake: slack > 0 ? Math.min(slack, ...remaining) : 0,
    lead, retry, due, slack, needed, covered, p,
    overdue: active - remaining.length,
  } as const;
}
