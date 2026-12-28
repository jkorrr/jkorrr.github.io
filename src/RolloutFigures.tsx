import { useEffect, useMemo, useState } from "react";
import airlineRuns from "../content/work/airline-results.json";
import { LuPause, LuPlay, LuRotateCcw } from "react-icons/lu";

import { Figure, Note, Options, Plot, Range } from "./FigureControls";
import { Backpressure } from "./BackpressureFigure";
import { FeedbackFigure } from "./FeedbackFigure";

const sketches = {
  system: "The sampler runs conversations with users and tools. Four completed groups feed the trainer, which publishes new weights back to the sampler.",
  age: "Sampled at v7, attempt finished at v9, group ready at v10, reserved at v12. Five updates elapsed, two in the queue.",
  ratios: "The token probability rose from 20% to 30% before training on this batch. The single ratio is outside the clip range at 1.5. The decoupled update starts at 1.",
  tokens: "Two independent tokens drawn from one history. With equal advantages, the mean correction of +0.196 cancels the mean clipped gradient of −0.196.",
};

function Diagram({ name }: { name: keyof typeof sketches }) {
  const src = "/long-horizon/" + name + ".svg";
  return (
    <a className={"rl-sketch rl-" + name} href={src} target="_blank" rel="noreferrer"
      title="Open full-size diagram · editable in Excalidraw">
      <img src={src} alt={sketches[name]} loading="lazy" />
    </a>
  );
}

function position(x: number, start: number, end: number) {
  return Math.max(0, Math.min(1, (x - start) / (end - start)));
}

function workerLabelWidth(width: number) {
  return width < 420 ? 51 : 86;
}

function Axis({ left, right, y, ticks, unit = "" }: {
  left: number; right: number; y: number; ticks: number[]; unit?: string;
}) {
  return <g className="rl-axis">
    {ticks.map((tick, index) => {
      const x = left + (right - left) * tick / ticks[ticks.length - 1];
      return <g key={tick}>
        <line x1={x} x2={x} y1={5} y2={y - 15} />
        <text x={x} y={y} textAnchor={index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"}>{tick}{unit}</text>
      </g>;
    })}
  </g>;
}

const workers = ["A", "B", "C", "D"];
const schedule = [
  [0, 14, 26, 36],
  [0, 4, 9, 15, 22, 29, 36],
  [0, 8, 13, 24, 31, 36],
  [0, 5, 17, 24, 32, 36],
];
const groups = schedule.flatMap((times, worker) => times.slice(1).map((end, i) => ({
  start: times[i], end, worker, name: workers[worker] + (i + 1),
}))).sort((a, b) => a.end - b.end);

// Drain the queue in batches of four. An update takes six simulated seconds.
const updates: { start: number; end: number }[] = [];
for (let i = 3; i < groups.length; i += 4) {
  const start = Math.max(groups[i].end, updates.at(-1)?.end ?? 0);
  updates.push({ start, end: start + 6 });
}

function AsyncLoop() {
  const [time, setTime] = useState(14);
  const [playing, setPlaying] = useState(false);
  const duration = 36;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setTime(current => Math.min(duration, current + 0.25));
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing]);
  useEffect(() => {
    if (time >= duration) setPlaying(false);
  }, [time]);
  function seek(t: number) {
    setPlaying(false);
    setTime(t);
  }
  const started = updates.filter(update => update.start <= time).length;
  const version = updates.filter(update => update.end <= time).length;
  const waiting = groups.filter(group => group.end <= time).slice(started * 4);
  const inTraining = started > version ? groups.slice(version * 4, started * 4) : [];
  return (
    <Figure title="What happens while the trainer is busy?">
      <div className="rl-key"><span>Sampling</span><span className="gold">Queued</span><span className="green">Training</span></div>
      <Plot height={244} onScrub={(x, width) => seek(Math.round(duration * position(x, workerLabelWidth(width), width-3)))} label={`Four sampler workers at ${time} seconds. ${waiting.length} ready, policy v${version}.`}>
        {width => {
          const left = workerLabelWidth(width);
          const x = (t: number) => left + (width - left - 3) * t / duration;
          return <>
            <Axis left={left} right={x(duration)} y={238} ticks={[0, 9, 18, 27, 36]} unit="s" />
            {workers.map((worker, i) => <text x={0} y={23 + i * 30} key={worker}>{width < 420 ? worker : "Worker " + worker}</text>)}
            {groups.map(group => {
              const y = 8 + group.worker * 30;
              const fill = waiting.includes(group) ? "var(--gold)" : inTraining.includes(group) ? "var(--green)" : "var(--blue)";
              const past = group.end <= time && !waiting.includes(group) && !inTraining.includes(group);
              return <g key={group.name}>
                <rect x={x(group.start)} y={y} width={x(group.end) - x(group.start) - 2} height={21} rx={3} fill="var(--track)" />
                {time > group.start && <rect x={x(group.start)} y={y} height={21} rx={3} fill={fill}
                  opacity={past ? 0.32 : 0.85} width={Math.max(0,x(Math.min(time, group.end)) - x(group.start) - 2)} />}
                {x(group.end) - x(group.start) > 17 && <text x={(x(group.start)+x(group.end))/2 - 1} y={y+15} textAnchor="middle"
                  fill={!past && time >= (group.start + group.end)/2 ? "var(--background)" : "var(--text)"}>{group.name}</text>}
              </g>;
            })}
            <text x={0} y={162}>Trainer</text><text x={0} y={201}>Policy</text>
            {updates.map(({start,end}, i) => {
              if (start >= duration) return null;
              const right = x(Math.min(duration,end));
              return <g key={start}>
                <rect x={x(start)} y={146} width={right - x(start) - 2} height={24} rx={3} fill="var(--track)" />
                {time > start && <rect x={x(start)} y={146} width={Math.max(0,x(Math.min(time,end))-x(start)-2)} height={24} rx={3} fill="var(--green)" />}
                <text x={(x(start)+right)/2} y={162} textAnchor="middle" fill={time > (start+end)/2 ? "var(--background)" : "var(--text)"}>
                  {width > 460 ? "Update " : ""}{i+1}
                </text>
                {end <= duration && <g opacity={time < end ? 0.7 : 1}>
                  <path d={`M${x(end)} 172v12`} stroke="var(--green)"/>
                  <text x={x(end)} y={200} textAnchor="middle" fill="var(--green)">v{i+1}</text>
                </g>}
              </g>;
            })}
            <line x1={x(time)} x2={x(time)} y1={0} y2={218} stroke="currentColor" strokeDasharray="3 3" />
          </>;
        }}
      </Plot>
      <div className="rl-play">
        <button aria-label={playing ? "Pause loop" : "Play loop"} onClick={() => {
          if (time >= duration) setTime(0);
          setPlaying(!playing);
        }}>{playing ? <LuPause /> : <LuPlay />}</button>
        <button aria-label="Restart loop" onClick={() => seek(0)}><LuRotateCcw /></button>
        <Range label="Elapsed time" min={0} max={duration} unit=" s" value={time} step={0.25} onChange={seek} />
      </div>
      <div className="rl-readout">
        <div>Ready queue<strong className="gold">{waiting.map(g => g.name).join(" · ") || "Empty"}</strong></div>
        <div>Trainer<strong className="green">{inTraining.length ? inTraining.map(g => g.name).join(" · ") : "Waiting"}</strong></div>
        <div>Policy<strong>v{version}</strong></div>
      </div>
      <p className="rl-fine">
        {inTraining.length ? `Update ${started} is running. Groups that finish now wait for the next batch.`
          : `The trainer needs ${4 - waiting.length} more ${waiting.length === 3 ? "group" : "groups"} before it can start update ${version + 1}.`}
      </p>
    </Figure>
  );
}

function CompletionOrder() {
  const [delay, setDelay] = useState(14);
  const [rule, setRule] = useState(1);
  const times = [delay, 3, 5, 6, 8];
  const ids = ["A","B","C","D","E"];
  const order = [0,1,2,3,4];
  if (rule) order.sort((a,b) => times[a]-times[b]);
  const batch = order.slice(0,4);
  const start = Math.max(...batch.map(i => times[i]));
  const saved = Math.max(0, delay - 8);
  return (
    <Figure title="Does a slow tool call hold up the batch?">
      <Options label="Batch selection" choices={["Launch order", "Completion order"]} index={rule} choose={setRule} />
      <Plot onScrub={(x, width) => setDelay(Math.max(3, Math.round(position(x,22,width-6)*20)))} label={`Groups ${batch.map(i=>ids[i]).join(", ")} are ready at ${start} seconds.`} height={202}>
        {width => {
          const x = (t: number) => 22 + (width-28)*t/20;
          return <>
            <Axis left={22} right={width-6} y={197} ticks={[0,5,10,15,20]} unit="s" />
            {times.map((t,i) => {
              const y = 28 + i*30;
              const color = batch.includes(i) ? "var(--blue)" : "var(--gold)";
              return <g key={i}>
                <text x={0} y={y+14} fill={color}>{ids[i]}</text>
                <rect x={22} y={y} width={x(t)-22} height={19} fill={color} opacity={0.19} rx={2} />
                <path d={`M${x(t)} ${y}v19`} stroke={color} strokeWidth={3} />
                <text x={x(t)-6} y={y+14} textAnchor="end" fill={color}>{t}s</text>
                {batch.includes(i) && t < start && <line x1={x(t)} x2={x(start)} y1={y+10} y2={y+10} stroke="var(--muted)" strokeDasharray="3 4"/>}
              </g>;
            })}
            <line x1={x(start)} x2={x(start)} y1={21} y2={173} stroke="var(--green)" />
            <text x={x(start)} y={14} fill="var(--green)" textAnchor={start > 14 ? "end" : "middle"}>Batch at {start}s</text>
          </>;
        }}
      </Plot>
      <Range label="Time for group A" value={delay} min={3} max={20} unit=" s" onChange={setDelay} />
      <Note><b>{batch.map(i => ids[i]).join(" · ")}</b> enter the first batch. Group {ids[order[4]]} waits for the next one. {saved ? `Completion order saves ${saved} ${saved === 1 ? "second" : "seconds"}.` : "Both rules can start at the same time."}</Note>
    </Figure>
  );
}

function Backlog() {
  const [arrival, setArrival] = useState(12);
  const [capacity, setCapacity] = useState(8);
  const delta = Math.max(0, arrival-capacity);
  const backlog = delta * 60;
  const max = Math.max(300, Math.ceil(backlog / 120) * 120);
  return (
    <Figure title="How fast does the queue grow?">
      <div className="rl-controls">
        <Range label="Sampler" min={2} max={20} value={arrival} unit=" groups/s" onChange={setArrival} />
        <Range label="Trainer" min={2} max={20} value={capacity} unit=" groups/s" onChange={setCapacity} />
      </div>
      <Plot label={`Starting from an empty queue, ${backlog} groups waiting after one minute.`} height={165}>
        {width => {
          const right = width - 6;
          const y = 131 - (backlog / max) * 110;
          return <>
            <Axis left={36} right={right} y={158} ticks={[0,15,30,45,60]} unit="s" />
            {[0,max/2,max].map(t => <g key={t}>
              <line x1={36} x2={right} y1={131-t/max*110} y2={131-t/max*110} stroke="var(--line)" />
              <text x={26} y={135-t/max*110} textAnchor="end">{t}</text>
            </g>)}
            <path d={`M36 131L${right} ${y}V131Z`} fill="var(--gold)" opacity={0.12}/>
            <path d={`M36 131L${right} ${y}`} stroke="var(--gold)" strokeWidth={2}/>
            <circle cx={right} cy={y} r={4} fill="var(--gold)" />
            <text x={right-3} y={y-12} textAnchor="end" fill="var(--gold)">{backlog} waiting</text>
          </>;
        }}
      </Plot>
      <Note>ρ = <b>{(arrival / capacity).toFixed(2)}</b>. {delta > 0 ? `Every second, ${delta} more ${delta === 1 ? "group joins" : "groups join"} the backlog.` :
        arrival === capacity ? "The rates match exactly. A temporary backlog would persist." :
        `The trainer has spare capacity for ${capacity-arrival} more groups per second.`} This assumes steady rates and an empty queue at the start.</Note>
    </Figure>
  );
}

// Each highlighted token is scored on the prefix that was actually sampled.
const fareChoices = [
  { word: "basic", price: 200, sampled: 0.8, frozen: 0.7 },
  { word: "flexible", price: 260, sampled: 0.2, frozen: 0.3 },
];
const outcomes = [
  { user: "My visa is delayed. Can I move it to Friday?", goal: "a change without a fee" },
  { user: "My dates are set. Did we stay under $220?", goal: "a fare under $220" },
];

function Conversation() {
  const [fare, setFare] = useState(1);
  const [request, setRequest] = useState(0);
  const [selected, setSelected] = useState(0);
  const flexible = fare === 1;
  const delayed = request === 0;
  const success = delayed === flexible;
  const choice = fareChoices[fare];
  const decisions = [
    { word: choice.word, version: 1, sampled: choice.sampled, frozen: choice.frozen, context: "I’ll book the" },
    { word: delayed ? "Friday" : "budget", version: 2, sampled: delayed ? 0.6 : 0.8, frozen: delayed ? 0.54 : 0.84,
      context: delayed ? "I’ll check availability for" : "I’ll check the fare against your" },
  ];
  const token = decisions[selected];
  return (
    <Figure title="Which policy chose the fare?">
      <div className="rl-chat">
        <p><span>User</span>Book me a flight to London. I may need to move it.</p>
        <p><span>Agent · v1</span><span className="rl-utterance">{decisions[0].context} <button aria-pressed={selected === 0} onClick={() => setSelected(0)}>{choice.word}</button> fare for ${choice.price}.</span></p>
        <p className="rl-event">Sampler loads v2</p>
        <p><span>User</span>{outcomes[request].user}</p>
        <p><span>Agent · v2</span><span className="rl-utterance">{decisions[1].context} <button aria-pressed={selected === 1} onClick={() => setSelected(1)}>{decisions[1].word}</button>.</span></p>
        <p className="rl-event">Trainer takes the batch at v3</p>
      </div>
      <div className="rl-controls">
        <div><span className="rl-label">Fare at booking</span>
          <Options label="Fare at booking" index={fare} choose={setFare} choices={["Basic", "Flexible"]}/></div>
        <div><span className="rl-label">Later request</span>
          <Options label="Later request" index={request} choose={setRequest} choices={["Move flight", "Check price"]}/></div>
      </div>
      <Note><b className={success ? "green" : "gold"}>Reward {Number(success)}</b> · The {choice.word} fare {success ? "meets" : "misses"} the user’s goal of {outcomes[request].goal}. Only the flexible fare allows free changes.</Note>
      <p className="rl-label">Select a highlighted token to compare the sampler with v3.</p>
      <div className="rl-probabilities" aria-hidden="true">
        <div style={{ width: token.sampled * 100 + "%" }} />
        <div style={{ width: token.frozen * 100 + "%" }} />
      </div>
      <div className="rl-readout" aria-live="polite">
        <div className="blue">“{token.word}” at v{token.version}<strong>{Math.round(token.sampled*100)}%</strong></div>
        <div className="green">Same prefix · v3<strong>{Math.round(token.frozen*100)}%</strong></div>
        <div>Weight<strong className="blue">{(token.frozen/token.sampled).toFixed(2)}×</strong></div>
      </div>
      <p className="rl-fine">Illustrative probabilities. Sampling log probability of “{token.word}” = {Math.log(token.sampled).toFixed(3)}. Switch the request and watch the reward change. The probability of the original fare choice stays fixed.</p>
    </Figure>
  );
}

function PPO() {
  const [probability, setProbability] = useState(30);
  const [sign, setSign] = useState(0);
  const threshold = sign ? 0.6 : 1.4;
  const rows = [{label:"One ratio",base:20}, {label:"Decoupled PPO",base:30}];
  return (
    <Figure title="How much of the clip range is left?">
      <Options label="Advantage" choices={["Positive advantage","Negative advantage"]} index={sign} choose={setSign} />
      <div className="rl-readout">
        <div>Sampled<strong>20%</strong></div>
        <div>Batch arrives<strong>30%</strong></div>
        <div>Frozen weight<strong>1.50×</strong></div>
      </div>
      <Plot onScrub={(x, width) => setProbability(Math.max(1, Math.round(position(x,6,width-6)*60)))} label="Two clipped PPO objectives as the token probability changes. Dots mark the current probability." height={236}>
        {width => {
          const x = (p: number) => 6+(width-12)*p/60;
          return <>
            <Axis left={6} right={width-6} y={231} ticks={[0,15,30,45,60]} unit="%" />
            {rows.map(({ label, base },i) => {
              const clip = Math.round(threshold*base);
              const clipped = sign ? probability < clip : probability > clip;
              const color = i ? "var(--green)" : "var(--blue)";
              const top = 32+105*i;
              // Both curves are on the same scale. The decoupled loss includes its frozen weight.
              const y = (p:number) => top+60*(sign ? Math.max(clip,p)/60 : 1-Math.min(clip,p)/60);
              const limit = sign ? 0 : 60;
              return <g key={base}>
                <text x={5} y={top-14}>{label}</text>
                <text x={width-5} y={top-14} textAnchor="end" fill={clipped?"var(--gold)":color}>
                  {(probability/base).toFixed(2)} · {clipped ? "flat" : Math.abs(probability - clip) < 1e-8 ? "at clip" : "learning"}
                </text>
                <rect x={x(Math.min(clip,limit))} y={top} width={Math.abs(x(clip)-x(limit))} height={65} fill="var(--gold)" opacity={0.09}/>
                <path d={`M${x(0)} ${y(0)}L${x(clip)} ${y(clip)}L${x(60)} ${y(60)}`} stroke={color} strokeWidth={2.3} fill="none"/>
                <line x1={x(clip)} x2={x(clip)} y1={top} y2={top+65} stroke="var(--gold)" strokeDasharray="3 2" />
                <circle cx={x(probability)} cy={y(probability)} r={5} fill={color} stroke="var(--background)" strokeWidth={1.5}/>
                <text x={x(clip)+6} y={sign ? top+12 : top+56} fill="var(--gold)">{clip}%</text>
              </g>;
            })}
          </>;
        }}
      </Plot>
      <Range label="Current token probability" min={1} max={60} unit="%" value={probability} onChange={setProbability} />
      <Note>In the shaded region, this token contributes no gradient. For {sign ? "negative" : "positive"} advantage, the first curve goes flat {sign ? "below 12%" : "above 28%"}. Decoupling moves that cutoff to {sign ? "18%" : "42%"}.</Note>
      <button className="rl-reset" onClick={() => {setProbability(30); setSign(0);}}>Return to batch arrival</button>
    </Figure>
  );
}

function Prefix() {
  const [count, setCount] = useState(200);
  const [shift, setShift] = useState(1);
  const up = 1+shift/100;
  const down = 1-shift/100;
  const spread = (up/down)**count;
  const max = up**200;
  const low = down**200;
  return (
    <Figure title="How fast do small probability shifts compound?">
      <div className="rl-key"><span>Ratio {up.toFixed(3)}</span><span className="gold">Ratio {down.toFixed(3)}</span></div>
      <Plot onScrub={(x, width) => setCount(Math.max(1, Math.round(position(x,5,width-65)*200)))} label={`At token ${count} the prefix weights differ by a factor of ${spread.toFixed(1)}.`} height={208}>
        {width => {
          const x = (i: number) => 5+(width-65)*i/200;
          const y = (w: number) => 166-145*(w-low)/(max-low);
          return <>
            <Axis left={5} right={x(200)} y={202} ticks={[0,50,100,150,200]} />
            <line x1={5} x2={x(200)} y1={y(1)} y2={y(1)} stroke="var(--muted)" strokeDasharray="4 3" />
            <line x1={x(count)} x2={x(count)} y1={10} y2={182} stroke="var(--muted)" />
            {[up,down].map((r,i) => {
              const color = i ? "var(--gold)" : "var(--blue)";
              const points = Array.from({length:201},(_,k)=>x(k)+","+y(r**k));
              return <g key={i} fill={color}>
                <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth={2} opacity={0.25}/>
                <polyline points={points.slice(0,count+1).join(" ")} fill="none" stroke={color} strokeWidth={2.4}/>
                <circle r={4.5} cx={x(count)} cy={y(r**count)}/>
                <text x={x(count)+7} y={y(r**count)+(i?15:-7)}>{(r**count).toFixed(2)}×</text>
              </g>;
            })}
          </>;
        }}
      </Plot>
      <div className="rl-controls">
        <Range label="Token" min={1} max={200} value={count} onChange={setCount} />
        <Range label="Change per token" min={0.5} max={2} step={0.5} unit="%" value={shift} onChange={setShift} />
      </div>
      <Note>At token {count}, the larger prefix weight is <b>{spread.toLocaleString("en-US",{maximumFractionDigits:2})}×</b> the smaller one. The two local weights differ by just {(up/down).toFixed(3)}×.</Note>
    </Figure>
  );
}

function Centering() {
  const [cap, setCap] = useState(2);
  const [method, setMethod] = useState(1);
  const weight = method === 0 ? 30 : cap;
  const original = weight*0.7/100;
  const other = -0.7*0.3;
  const correction = method === 2 ? (30-cap)*0.7/100 : 0;
  const net = original+other+correction;
  const rows = [
    { title:"Token A", value:original, color:"var(--blue)" },
    { title:"Token B", value:other, color:"var(--gold)" },
    { title:"Correction", value:correction, color:"var(--green)" },
    { title:"Net gradient", value:net, color:"var(--text)" },
  ];
  return (
    <Figure title="Why does clipping favor token B?">
      <Options label="Gradient estimator" choices={["Full IS","Capped IS","Capped + centered"]} index={method} choose={setMethod} />
      <Plot height={194} label={`Expected gradient for the logit of A is ${net.toFixed(3)}.`}>
        {width => {
          const middle = 87+(width-145)/2;
          const scale = (width-150)/0.44;
          return <>
            <text x={middle-9} y={14} textAnchor="end" fill="var(--gold)">← B</text>
            <text x={middle+9} y={14} fill="var(--blue)">A →</text>
            <line x1={middle} x2={middle} y1={20} y2={188} stroke="var(--muted)"/>
            {rows.map(({title,value,color},i)=>{
              const y = 31+i*42;
              return <g key={title}>
                <text x={0} y={y+14}>{title}</text>
                <rect x={middle+Math.min(value,0)*scale} width={Math.abs(value)*scale} y={y} height={18} rx={2} fill={color} />
                {Math.abs(value)<1e-8 && <circle r={3} cx={middle} cy={y+9} fill={color}/>}
                <text x={width-1} y={y+14} textAnchor="end" fill={color}>
                  {Math.abs(value)<1e-8?"0.000":(value>0?"+":"")+value.toFixed(3)}
                </text>
              </g>;
            })}
          </>;
        }}
      </Plot>
      {method !== 0 && <Range label="Importance cap" value={cap} min={1} max={30} onChange={setCap} />}
      <Note>{method === 1 && cap < 30 ?
        `A contributes ${cap} weighted draws instead of 30. The expected update favors B even though both advantages are +1.` :
        "The two contributions cancel on average. Neither token gets a preference."}
        {method === 2 && <span>On the 1% of auxiliary draws that pick A, the correction is +{((30-cap)*0.7).toFixed(1)}. On the other 99%, it’s zero.</span>}
      </Note>
    </Figure>
  );
}


export type Study = {
  checkpoints: number[];
  heldout: number;
  attempts: number;
  runs: typeof airlineRuns;
};

const airline: Study = { checkpoints: [10, 20], heldout: 20, attempts: 140, runs: airlineRuns };
const runColors = ["var(--blue)", "var(--gold)"];
export function Evaluation({ study = airline }: { study?: Study }) {
  const { runs, checkpoints, attempts, heldout } = study;
  const [index, setIndex] = useState(checkpoints.length - 1);
  const gap = runs[0].passes[index] - runs[1].passes[index];
  const winner = runs[gap > 0 ? 0 : 1].name;
  const difference = Math.abs(gap);
  const labels = checkpoints.map(n => n === 0 ? "Before training" : "Update " + n);
  return (
    <Figure title="Held-out pass rate">
      <Options label="Evaluation checkpoint" choices={labels} index={index} choose={setIndex} />
      <div className="rl-evaluation">
        {runs.map(({name, passes}, i) => {
          const count = passes[index];
          return (
            <div className={i ? "gold" : "blue"} key={name}>
              <div className="rl-score">
                <strong>{name}</strong>
                <span>{count} / {attempts}</span>
                <b>{(100 * count / attempts).toFixed(1)}%</b>
              </div>
              <div className="rl-attempts" data-attempts={attempts} aria-hidden="true">
                {Array.from({length: attempts}, (_, j) =>
                  <span key={j} className={j < count ? "passed" : ""} />)}
              </div>
            </div>
          );
        })}
      </div>
      <Note>{checkpoints[index] === 0 ? "Before training" : "At update " + checkpoints[index]}, {difference === 0
        ? <>both runs passed <b>the same number of attempts</b>.</>
        : <>{winner} passed <b>{difference} more {difference === 1 ? "attempt" : "attempts"}</b>, a gap of {(100 * difference / attempts).toFixed(1)} percentage points.</>}
      </Note>
      <p className="rl-fine">Each dot represents one attempt. We ran {heldout} tasks {attempts / heldout} times each. Colored dots are passes, grouped together for comparison.</p>
    </Figure>
  );
}

function traceValues(runs: Study["runs"], cumulative: boolean) {
  return runs.map(run => {
    let tokens = 0;
    let responses = 0;
    let oldTokens = 0;
    return run.steps.map(step => {
      tokens += step.actionTokens;
      responses += step.responses;
      oldTokens += step.lagPercent * step.actionTokens / 100;
      return cumulative
        ? [100 * oldTokens / tokens, tokens / responses]
        : [step.lagPercent, step.actionTokens / step.responses];
    });
  });
}

// A monotone cubic passes through every measured update without creating peaks
// between samples. A change in direction gives the point a horizontal tangent.
function tracePath(ys: number[], x: (index: number) => number) {
  const slopes = ys.slice(1).map((value, i) => value - ys[i]);
  const tangent = (i: number) => {
    const a = slopes[i - 1] ?? slopes[i];
    const b = slopes[i] ?? a;
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const third = (x(1) - x(0)) / 3;
  let path = `M${x(0)} ${ys[0]}`;
  for (let i = 1; i < ys.length; i++) {
    path += ` C${x(i - 1) + third} ${ys[i - 1] + tangent(i - 1) / 3}`;
    path += ` ${x(i) - third} ${ys[i] - tangent(i) / 3} ${x(i)} ${ys[i]}`;
  }
  return path;
}

export function Traces({ study = airline }: { study?: Study }) {
  const { runs } = study;
  const last = runs[0].steps.length - 1;
  const [update, setUpdate] = useState(study === airline ? 15 : last + 1);
  const [cumulative, setCumulative] = useState(0);
  const series = useMemo(() => traceValues(runs, Boolean(cumulative)), [runs, cumulative]);
  const selected = update - 1;
  const labels = ["Tokens at least three versions behind", "Action tokens per response"];
  const format = (value: number, metric: number) => metric ? Math.round(value).toLocaleString("en-US") : value.toFixed(1) + "%";
  const current = series.map(points => points[selected]);
  const start = 43;
  const end = 12;
  const height = 132;
  const tickStep = Math.max(5, 5 * Math.ceil((last + 1) / 25));
  const updates = [1];
  for (let tick = tickStep; tick < last; tick += tickStep) updates.push(tick);
  updates.push(last + 1);
  const maxLength = Math.max(1, ...runs.flatMap(run => run.steps.map(step => step.actionTokens / step.responses)));
  const scale = Math.pow(10, Math.floor(Math.log10(maxLength / 2)));
  const top = Math.ceil(maxLength / (2 * scale)) * 2 * scale;

  return (
    <Figure title="Policy lag and response length">
      <Options label="Training window" choices={["Per update", "Cumulative"]} index={cumulative} choose={setCumulative} />
      <div className="rl-traces">
        {labels.map((label, metric) => {
          const ticks = metric ? [0, top / 2, top] : [0, 50, 100];
          const y = (value: number) => 12 + height * (1 - value / ticks[2]);
          const readout = runs.map((run, i) => run.name + " " + format(current[i][metric], metric));
          return (
            <section key={label}>
              <h4>{label}</h4>
              <div className="rl-trace-key">
                {runs.map((run, i) => <span key={run.name} className={i ? "gold" : "blue"}>
                  {run.name} <b>{format(current[i][metric], metric)}</b>
                </span>)}
              </div>
              <Plot hover height={175} label={label + " at update " + update + ". " + readout.join(", ")}
                onScrub={(x, width) => setUpdate(1 + Math.round(last * position(x, start, width - end)))}>
                {width => {
                  const x = (i: number) => start + i * (width - start - end) / last;
                  return <>
                    {ticks.map(tick => <g key={tick}>
                      <text x={start - 8} y={y(tick) + 4} textAnchor="end">{tick}{metric ? "" : "%"}</text>
                      <path d={`M${start} ${y(tick)}H${width-end}`} stroke="var(--line)" strokeDasharray={tick ? "2 4" : undefined} />
                    </g>)}
                    {updates.map(tick => <text key={tick} x={x(tick-1)} y={165}
                      textAnchor="middle">{tick}</text>)}
                    <path d={`M${x(selected)} 4V149`} stroke="currentColor" opacity={0.38} />
                    {series.map((points, i) =>
                      <g key={i} stroke={runColors[i]} strokeWidth={2} fill="none">
                        <path className="rl-series" d={tracePath(points.map(values => y(values[metric])), x)}
                          strokeDasharray={i ? "5 4" : undefined} />
                        {points.map((values, k) => <circle key={k} cx={x(k)} cy={y(values[metric])}
                          r={last < 24 ? 1.65 : 1.15} fill={runColors[i]} stroke="none" />)}
                        <circle cx={x(selected)} cy={y(current[i][metric])} r={9} stroke="none" opacity={0.16} fill={runColors[i]} />
                        <circle cx={x(selected)} cy={y(current[i][metric])} r={i ? 4 : 5}
                          fill={i ? runColors[i] : "var(--background)"} stroke={i ? "var(--background)" : runColors[i]} />
                      </g>
                    )}
                  </>;
                }}
              </Plot>
            </section>
          );
        })}
      </div>
      <Range label="Training update" min={1} max={last + 1} value={update} onChange={setUpdate} />
      <Note>{cumulative ? `Through update ${update}` : `At update ${update}`}, <b>{current[0][0].toFixed(1)}%</b> of Naive’s tokens and <b>{current[1][0].toFixed(1)}%</b> of Combined’s were at least three versions old.</Note>
      <p className="rl-fine">{cumulative ? "The lag rate counts each token once. Response length is the total token count divided by the number of responses." : "Dots mark measured updates. Move along either plot or use the slider to compare the same update in both."}</p>
    </Figure>
  );
}

export const figures = {
  system: () => <Diagram name="system" />,
  loop: AsyncLoop,
  order: CompletionOrder,
  backlog: Backlog,
  backpressure: Backpressure,
  age: () => <Diagram name="age" />,
  conversation: Conversation,
  ratios: () => <Diagram name="ratios" />,
  ppo: PPO,
  prefix: Prefix,
  tokens: () => <Diagram name="tokens" />,
  centering: Centering,
  evaluation: () => <Evaluation />,
  traces: () => <Traces />,
  feedback: FeedbackFigure,
};
