import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';
import { parseHex } from '../../lib/visualization/vibes';

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tip: string;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tipSide?: 'top' | 'bottom' | 'left';
};

/** Round icon-only button with an accessible label and a tooltip. */
export function IconButton({ tip, active, size = 'md', tipSide = 'top', className = '', children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={tip}
      aria-pressed={active}
      data-tip={tip}
      data-tip-side={tipSide}
      className={`icon-btn icon-btn-${size} ${active ? 'is-active' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  hint?: string;
}

/** One row: label, value chip, and a slim track with a round thumb. */
export function Slider({ label, value, min, max, step = 0.01, onChange, format, hint }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="field" title={hint}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <span className="field-value">{format ? format(value) : value.toFixed(2)}</span>
      <input
        id={id}
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--pct' as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/** Any colour: the swatch opens the system picker, the field takes typed hex. */
export function ColorField({ label, value, onChange, hint }: { label: string; value: string; onChange: (hex: string) => void; hint?: string }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const hex = parseHex(text);
    if (hex) onChange(hex);
    else setText(value);
  };
  return (
    <div className="field" title={hint}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <label className="swatch" style={{ background: value }}>
        <input type="color" aria-label={`${label} picker`} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="hex">
        <span aria-hidden>#</span>
        <input
          id={id}
          value={text.replace('#', '').toUpperCase()}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            const hex = parseHex(e.target.value);
            if (hex && e.target.value.replace('#', '').length === 6) onChange(hex);
          }}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </div>
    </div>
  );
}

/** Switch: orange when on. */
export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle" title={hint}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden />
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  const tabs = (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.hint}
          className={o.value === value ? 'is-active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
  if (!label) return tabs;
  return (
    <div className="field is-stacked">
      <span className="field-label">{label}</span>
      {tabs}
    </div>
  );
}

/** ThreeTools-style heading: a white title, then a grey continuation. */
export function Section({ title, sub, children, aside }: { title: string; sub?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h3>
          {title}. {sub && <span>{sub}</span>}
        </h3>
        {aside}
      </header>
      <div className="section-body">{children}</div>
    </section>
  );
}
