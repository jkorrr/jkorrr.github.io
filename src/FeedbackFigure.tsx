import { useId, useState } from "react";
import { Figure, Note, Options, Plot, Range } from "./FigureControls";

// Illustrative probabilities for the same history, independent of the measured runs.
const examples = [
  { label: "Early · 2 updates", probability: 48 },
  { label: "Late · 8 updates", probability: 12 },
];
const sampled = 10;
const cap = 2 * sampled;
const max = 60;

export function FeedbackFigure() {
  const [example, setExample] = useState(0);
  const [current, setCurrent] = useState(examples[0].probability);
  const hatch = useId();
  // In this two-token example, b(B) can never exceed 2q(B) = 180%.
  const clipped = Math.max(0, current - cap);
  const feedback = clipped ? "var(--gold)" : "var(--green)";
  const action = clipped ? "Start fewer groups" : "Allow more groups";

  return (
    <Figure title="How far ahead should the sampler run?">
      <div className="rl-feedback">
        <Options label="Illustrative training stage" choices={examples.map(e => e.label)}
          index={example} choose={i => { setExample(i); setCurrent(examples[i].probability); }} />
        <Plot height={129} label={`Token A was sampled at ${sampled}%. The learner assigns ${current}%. The cap is ${cap}%, removing ${clipped} percentage points.`}
          onScrub={(x, width) => setCurrent(Math.max(1, Math.min(max, Math.round(max * (x - 1) / (width - 2)))))}>
          {width => {
            const full = width - 2;
            const scale = full / max;
            const limit = 1 + scale * cap;
            return <>
              <defs>
                <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(34)">
                  <rect width="5" height="5" fill="var(--gold)" opacity=".16" />
                  <path d="M0 0V5" stroke="var(--gold)" strokeWidth="3.5" />
                </pattern>
              </defs>
              <text x={limit + 7} y="13" fill="var(--muted)">2× cap · {cap}%</text>
              <line x1={limit} x2={limit} y1="5" y2="106" stroke="var(--muted)" strokeDasharray="2 3" />
              {["Sampler", "Learner"].map((label, i) => {
                const top = i ? 86 : 39;
                const p = i ? current : sampled;
                return <g key={label}>
                  <text x="1" y={top - 8}>{label}</text>
                  <text x={width - 1} y={top - 8} textAnchor="end" fill="var(--blue)">P(A) = {p}%</text>
                  <rect x="1" y={top} width={full} height="15" rx="2" fill="var(--track)" />
                  <rect className="feedback-mass" x="1" y={top} width={Math.min(p, cap)*scale}
                    height="15" rx="2" fill="var(--blue)" opacity={i ? 1 : .62} />
                </g>;
              })}
              <rect className="feedback-mass" x={limit} y="86" width={clipped * scale} height="15" fill={`url(#${hatch})`} />
              {[0, 20, 40, 60].map(n => <text key={n} x={1+n*scale} y="124" className="rl-axis"
                textAnchor={n === 0 ? "start" : n === max ? "end" : "middle"}>{n}%</text>)}
            </>;
          }}
        </Plot>
        <Range label="Learner probability of A" value={current} min={1} max={max} unit="%" onChange={setCurrent} />
        <Plot label={`Completed groups flow from sampler to learner. Proposed feedback at ${clipped}% clipped mass: ${action}.`} height={122}>
          {width => {
            const left = 32;
            const right = width - left;
            const mid = width / 2;
            const flow = (from: number, to: number) =>
              <path d={`M${from} 36H${to}m-5 -4 5 4 -5 4`} fill="none" stroke="var(--muted)" />;
            return <g textAnchor="middle">
              <text x={left} y="13">Sampler</text>
              <text x={mid} y="13">{width < 365 ? "Ready" : "Ready groups"}</text>
              <text x={right} y="13">Learner</text>
              {flow(left + 22, mid - 26)}
              {flow(mid + 26, right - 20)}
              <g fill="var(--blue)">
                {[[0,0],[-11,-4],[-6,7],[11,4],[6,-7]].map(([x,y],i) =>
                  <circle key={i} cx={left+x} cy={36+y} r="3.1" />)}
                {[-15, -7, 1, 9].map(x => <rect key={x} x={mid+x} y="28" width="6" height="16" rx="1.6" />)}
                <circle cx={right} cy="36" r="10" fill="none" stroke="var(--blue)" strokeWidth="1.5" />
                <circle cx={right} cy="36" r="5" />
              </g>
              <g fill="none" stroke={feedback} strokeWidth="1.4">
                <path d={`M${right} 54V76Q${right} 88 ${right-12} 88H${mid+71}`} />
                <path d={`M${mid-71} 88H${left+12}Q${left} 88 ${left} 76V54m-4 5 4 -5 4 5`} />
              </g>
              <text x={mid} y="82" fill={feedback} fontSize="15" fontWeight="550">{clipped}% clipped</text>
              <text x={mid} y="102">{action}</text>
            </g>;
          }}
        </Plot>
        <Note>In this two-token example, the sampler picks A {sampled}% of the time.
          {clipped > 0 ? <> Clipping takes A from {current}% to {cap}%, removing <b>{clipped}%</b> of the total mass.</>
            : <> Both weights fit under the cap, so <b>no mass is removed</b>.</>}
          {" "}The return arrow shows what I’d do if this persisted and the trainer had enough work.</Note>
      </div>
    </Figure>
  );
}
