import { useId, useState } from "react";
import { Figure, Note, Options, Plot, Range } from "./FigureControls";
import { BATCH, HISTORY, OUTSTANDING, WORKERS, decide, type Snapshot } from "./backpressure";
import "./backpressure.css";

const examples = ["Timing", "In flight", "Rejections", "Limits", "Startup", "Idle trainer"] as const;
const time = (seconds: number) => Number(seconds.toFixed(1)) + "s";
const groups = (n: number) => n + (n === 1 ? " group" : " groups");

function Capacity({ snapshot, late }: { snapshot: Snapshot; late: number }) {
  const active = snapshot.ages.length;
  const ready = snapshot.ready;
  const running = Array.from({ length: active }, (_, i) => i < late ? "late" : "running");
  const occupied = [...Array<string>(ready).fill("ready"), ...running];
  const bars = (slots: string[], max: number) => (
    <div className="bp-slots" aria-hidden="true">
      {Array.from({ length: max }, (_, i) => <i className={slots[i]} key={i}/>)}
    </div>
  );
  return (
    <div className="bp-capacity">
      <div className="bp-legend">
        <span className="gold">{ready} ready</span>
        <span className="blue">{active} running{late > 0 && ` (${late} overdue)`}</span>
      </div>
      <div className="bp-meters">
        <div>Workers <b>{active} / {WORKERS}</b>{bars(running, WORKERS)}</div>
        <div>Running + ready <b>{occupied.length} / {OUTSTANDING}</b>{bars(occupied, OUTSTANDING)}</div>
      </div>
    </div>
  );
}

type Forecast = Extract<ReturnType<typeof decide>, { due: number }>;

function Timeline({ forecast: f, p90, simple }: { forecast: Forecast; p90: number; simple: boolean }) {
  const hatch = useId();
  const start = Math.max(0, f.slack);
  const buffer = f.lead - p90 - f.retry;
  const rows = [
    ...(simple ? [
      { name: "Fixed", start: 10, duration: p90, color: "var(--blue)" },
      { name: "No buffer", start: Math.max(0, f.due - p90), duration: p90, color: "var(--blue)" },
    ] : []),
    { name: "Controller", start, duration: f.lead, color: "var(--green)" },
  ];
  const end = Math.max(f.due, ...rows.map(row => row.start + row.duration));
  const tick = Math.max(5, Math.ceil(end / 20) * 5);
  const height = 54 + rows.length * 55;
  const summary = rows.map(r => r.name + " start " + time(r.start) + ", budget through " + time(r.start + r.duration));
  return (
    <div className="bp-timeline">
      <Plot label={`First uncovered batch due in ${time(f.due)}. ${summary.join(". ")}.`} height={height}>
        {width => {
          const x = (t: number) => 4 + (width - 8) * t / (4 * tick);
          const due = x(f.due);
          const anchor = due < 45 ? "start" : due > width - 45 ? "end" : "middle";
          return <>
            <defs>
              <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse">
                <path d="M-1 1L1 -1M0 5L5 0M4 6L6 4" stroke="var(--green)" strokeWidth="1.5"/>
              </pattern>
            </defs>
            <text x={due} y={12} textAnchor={anchor} className="bp-due">Due {time(f.due)}</text>
            {[0,1,2,3,4].map(i => <g className="rl-axis" key={i}>
              <text x={x(i*tick)} y={height-4} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>
                {time(i*tick)}
              </text>
            </g>)}
            {rows.map((row,i) => {
              const y = 40 + i * 55;
              const last = i === rows.length - 1;
              const finish = row.start + row.duration;
              return <g key={row.name}>
                <text x={3} y={y-9}>{row.name} · {last && f.wake < f.slack ? "plan" : "start"} {time(row.start)}</text>
                <text x={width-3} y={y-9} textAnchor="end" fill={row.color}>
                  {last ? "Allow until" : "Ready"} {time(finish)}
                </text>
                <rect x={4} y={y} width={width-8} height={15} rx={3} fill="var(--track)" opacity={0.5} />
                <rect x={x(row.start)} y={y} width={x(p90)-4} height={15} rx={2} fill={row.color} opacity={0.9} />
                {last && <>
                  <rect x={x(start+p90)} width={x(buffer)-4} y={y} height={15} fill={`url(#${hatch})`} />
                  {f.retry > 0 && <rect x={x(start+p90+buffer)} width={x(f.retry)-4} y={y}
                    height={15} rx={2} fill="var(--gold)" />}
                </>}
                <path d={`M${due} ${y-4}v24`} stroke="var(--text)" strokeWidth={1.5}/>
                {Math.abs(finish-f.due) > 0.01 && <path
                  d={`M${x(finish)} ${y+21}v3H${due}v-3`} stroke="var(--gold)" fill="none"/>}
              </g>;
            })}
          </>;
        }}
      </Plot>
      <div className="bp-legend bp-lead">
        <span className="green">Generation {time(p90)}</span>
        <span className="green bp-margin">10% margin {time(buffer)}</span>
        {f.retry > 0 && <span className="gold">Retry {time(f.retry)}</span>}
      </div>
    </div>
  );
}

function Decision({ snapshot: s, forecast: f, example }: {
  snapshot: Snapshot; forecast: ReturnType<typeof decide>; example: typeof examples[number];
}) {
  const launch = f.slots ? "Start " + groups(f.slots) + " now." : "Wait.";
  if (f.reason === "full") return <Note><b>Wait.</b> {s.ages.length === WORKERS
    ? "All six workers are busy, even though there’s room in the queue."
    : "Two workers are free, but running and ready groups already fill all 12 slots."}</Note>;
  if (f.reason === "cold") return <Note><b>{launch}</b> {s.ready < BATCH
    ? "We need four ready groups. Until then, every free worker can start."
    : "One batch is ready. We pause new starts until we have enough timing history."}</Note>;
  if (f.reason === "collecting") return <Note><b>{launch}</b> The trainer is waiting for a batch. We fill every free slot immediately.</Note>;
  const early = f.wake < f.slack;
  const fixed = s.untilRequest + s.p90 - f.due;
  return (
    <Note>
      <b>{early ? "Recheck in " + time(f.wake) + "." : f.slack > 0 ? "Wait " + time(f.wake) + "." : launch}</b>{" "}
      {example === "Timing" && <>
        {f.due > s.p90 && <>The buffer moves the start {time(Math.min(f.due-s.p90, f.lead-s.p90))} earlier. </>}
        The fixed rule {fixed === 0 ? "finishes on time" : fixed > 0
          ? "leaves the trainer waiting " + time(fixed) : "finishes " + time(-fixed) + " early"}.
      </>}
      {example === "In flight" && (f.overdue
        ? "One group is overdue. The other three leave us one short for the next batch. "
        : "We’re counting on all four running groups to finish in time. ")}
      {example === "Rejections" && <>We expect {Math.round(100*f.p)}% of groups to pass the filter.
        With two running, we budget for {f.needed} more. </>}
      {f.slots > 0 && f.needed > f.slots && <>Only {f.slots} slots are free. </>}
      {early && <>That’s when the oldest group will be overdue if it’s still running.</>}
    </Note>
  );
}

export function Backpressure() {
  const [index, setIndex] = useState(0);
  const example = examples[index];
  const [p90, setP90] = useState(55);
  const [period, setPeriod] = useState(50);
  const [rejected, setRejected] = useState(4);
  const [alternate, setAlternate] = useState(false);
  const [busy, setBusy] = useState(2);
  // Illustrative timing history for the worked example. Rejections add one
  // median service time (here 60% of the selected 90th percentile).
  const s: Snapshot = {
    ready: 4, ages: [], period, p90, untilRequest: 10, state: "training",
    rejected: 0, median: p90 * 0.6,
  };
  if (example === "In flight") s.ages = [alternate ? 110 : 4, 3, 2, 1];
  if (example === "Rejections") {
    s.rejected = rejected;
    s.ages = [2, 1];
  }
  if (example === "Limits") {
    s.ages = alternate ? [4, 3, 2, 1] : [5, 4, 3, 2, 1, 0];
    s.ready = alternate ? 8 : 4;
  }
  if (example === "Startup") {
    s.state = "cold";
    s.ready = alternate ? 4 : 3;
    s.ages = alternate ? [2] : [3, 2];
  }
  if (example === "Idle trainer") {
    s.state = "collecting";
    s.ready = 2;
    s.ages = Array.from({length: busy}, (_, i) => i + 1);
    s.untilRequest = 0;
  }
  const f = decide(s);
  const toggle = example === "In flight" ? "Let one group run late"
    : example === "Limits" ? "Fill all 12 slots instead"
    : example === "Startup" ? "Finish the fourth group" : "";
  return (
    <Figure title="When should the sampler start again?">
      <div className="bp-example">
        <Options label="Backpressure example" choices={[...examples]} index={index}
          choose={i => {setIndex(i); setAlternate(false);}} />
        {toggle && <label className="bp-toggle">
          <input type="checkbox" checked={alternate} onChange={e => setAlternate(e.target.checked)}/>
          {toggle}
        </label>}
        {f.due !== undefined && <div className="rl-controls">
          <Range label="Group time · p90 of last 32" min={5} max={90} step={5}
            value={p90} unit=" s" onChange={setP90} />
          <Range label="Training time · median of last 5" min={10} max={90} step={5} value={period} unit=" s" onChange={setPeriod} />
          {example === "Rejections" && <Range label="Rejected groups" min={0} max={HISTORY}
            value={rejected} unit=" / 32" onChange={setRejected} />}
        </div>}
        {example === "Idle trainer" && <Range label="Busy workers" min={0} max={WORKERS}
          value={busy} onChange={setBusy} />}
        <Capacity snapshot={s} late={f.overdue ?? 0} />
        {f.due !== undefined && <>
          <p className="bp-cover">
            {f.covered === 1 ? "We have one batch covered." : "We have two batches covered."}
            {" "}We need the next one in <b>{time(s.untilRequest)} + {f.covered > 1 && "2 × "}{time(s.period)} = {time(f.due)}</b>.
          </p>
          <Timeline forecast={f} p90={s.p90} simple={example === "Timing"}/>
          <div className="bp-math">
            <div>Batch due<b>{time(f.due)}</b></div>
            <div>Time needed<b>− {time(f.lead)}</b></div>
            <div>Time to spare<b className={f.slack < 0 ? "gold" : "green"}>= {time(f.slack)}</b></div>
          </div>
        </>}
        <Decision snapshot={s} forecast={f} example={example} />
        {example === "Rejections" && <p className="rl-fine">The median here is {time(s.median)}. We count one extra success, so our estimate is ({HISTORY - rejected} + 1) / 33.</p>}
        {example === "Startup" && <p className="rl-fine">Forecasting starts after four groups finish and we measure one training interval.</p>}
      </div>
    </Figure>
  );
}
