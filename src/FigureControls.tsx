import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";

export function Figure({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <figure className="rl-demo" aria-labelledby={id}>
      <figcaption id={id}>{title}</figcaption>
      {children}
    </figure>
  );
}

export function Range({ label, value, min, max, unit = "", step = 1, onChange }: {
  label: string; value: number; min: number; max: number; unit?: string; step?: number;
  onChange: (value: number) => void;
}) {
  const display = value + unit;
  const progress = 100 * (value - min) / (max - min);
  return (
    <label className="rl-range">
      <span>{label}</span><output>{display}</output>
      <input type="range" aria-label={label} aria-valuetext={display} min={min} max={max}
        value={value} step={step} onChange={event => onChange(event.currentTarget.valueAsNumber)}
        style={{ backgroundSize: progress + "% 3px, 100% 3px" }} />
    </label>
  );
}

export function Options({ label, choices, index, choose }: {
  label: string; choices: string[]; index: number; choose: (index: number) => void;
}) {
  const name = useId();
  return (
    <div className="rl-options" role="radiogroup" aria-label={label}>
      {choices.map((title, i) => (
        <label key={title}>
          <input type="radio" name={name} checked={index === i} onChange={() => choose(i)} />
          {title}
        </label>
      ))}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="rl-note" role="status">{children}</p>;
}

// Measure the plot in CSS pixels so axes and labels stay legible at phone widths.
export function Plot({ label, height, children, onScrub, hover }: {
  label: string; height: number; children: (width: number) => ReactNode;
  hover?: boolean;
  onScrub?: (x: number, width: number) => void;
}) {
  const element = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(580);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, []);
  function scrub(event: PointerEvent<SVGSVGElement>) {
    if (onScrub && (event.currentTarget.hasPointerCapture(event.pointerId) || (hover && event.pointerType === "mouse"))) {
      onScrub(event.clientX - event.currentTarget.getBoundingClientRect().left, width);
    }
  }
  return (
    <svg ref={element} className="rl-plot" role="img" aria-label={label}
      data-interactive={onScrub ? "true" : undefined}
      onPointerDown={event => {
        if (!onScrub || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        scrub(event);
      }}
      onPointerMove={scrub}
      width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      {children(width)}
    </svg>
  );
}
