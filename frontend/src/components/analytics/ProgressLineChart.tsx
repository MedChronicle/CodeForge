import { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type Entry = { date: string; solved: number };
type Range = 7 | 30 | 90 | 'all';
type Mode = 'daily' | 'total';

const DAY = 86_400_000;
const ranges: Range[] = [7, 30, 90, 'all'];
const tick = { fill: '#64748b', fontSize: 10 };

// UTC arithmetic keeps calendar dates from shifting with timezones.
const toTime = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const formatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const formatDate = (value: unknown) => formatter.format(toTime(String(value)));

function todayTime() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/** One point per day (gaps count as 0), each with a trailing 7-day average. */
function buildSeries(data: Entry[], today: number) {
  const byDay = new Map<number, number>();
  for (const { date, solved } of data) {
    const time = toTime(date);
    if (Number.isFinite(time) && time <= today) byDay.set(time, (byDay.get(time) ?? 0) + solved);
  }
  if (!byDay.size) return [];

  const start = Array.from(byDay.keys()).reduce((a, b) => Math.min(a, b));
  const values: number[] = [];
  return Array.from({ length: (today - start) / DAY + 1 }, (_, index) => {
    const time = start + index * DAY;
    values.push(byDay.get(time) ?? 0);
    const week = values.slice(-7);
    return {
      date: new Date(time).toISOString().slice(0, 10),
      solved: values[index],
      average: Number((week.reduce((sum, value) => sum + value, 0) / week.length).toFixed(1)),
    };
  });
}

function Toggle<T extends string | number>({ label, options, value, onChange, format }: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  format: (value: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-white/[.08] p-0.5">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={`rounded-md px-2.5 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan ${
            option === value ? 'bg-cyan/15 text-cyan' : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

export function ProgressLineChart({ data }: { data: Entry[] }) {
  const [range, setRange] = useState<Range>(30);
  const [mode, setMode] = useState<Mode>('daily');
  const today = todayTime();
  const series = useMemo(() => buildSeries(data, today), [data, today]);

  const visible = useMemo(() => {
    // A fixed range is padded with empty days, even before the first entry.
    let points = series;
    if (range !== 'all' && series.length) {
      const known = new Map(series.map((point) => [point.date, point]));
      points = Array.from({ length: range }, (_, index) => {
        const date = new Date(today - (range - 1 - index) * DAY).toISOString().slice(0, 10);
        return known.get(date) ?? { date, solved: 0, average: 0 };
      });
    }
    let running = 0;
    return points.map((point) => ({ ...point, total: (running += point.solved) }));
  }, [series, range, today]);

  if (!series.length) {
    return <div className="flex h-64 items-center justify-center text-sm text-slate-500">Solve a problem to start your chart.</div>;
  }

  const total = visible[visible.length - 1]?.total ?? 0;

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-400">
          <span className="text-lg font-semibold tabular-nums text-cyan">{total}</span> solved ·{' '}
          {(total / visible.length).toFixed(1)} per day
        </p>
        <div className="flex flex-wrap gap-2">
          <Toggle label="View" options={['daily', 'total'] as const} value={mode} onChange={setMode} format={(value) => (value === 'daily' ? 'Daily' : 'Cumulative')} />
          <Toggle label="Range" options={ranges} value={range} onChange={setRange} format={(value) => (value === 'all' ? 'All' : `${value}D`)} />
        </div>
      </div>

      <div className="h-64" role="img" aria-label={`Progress chart: ${total} problems solved over ${visible.length} days`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={visible} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="progress-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
            <XAxis dataKey="date" tick={tick} tickFormatter={formatDate} minTickGap={24} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
            <Tooltip
              labelFormatter={formatDate}
              contentStyle={{ background: '#111426', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, color: '#fff' }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area
              type="monotone"
              name={mode === 'daily' ? 'Solved' : 'Total solved'}
              dataKey={mode === 'daily' ? 'solved' : 'total'}
              stroke="#22d3ee"
              strokeWidth={2.5}
              fill="url(#progress-fill)"
              dot={visible.length <= 30 ? { fill: '#22d3ee', r: 3 } : false}
              activeDot={{ r: 5 }}
            />
            {mode === 'daily' && (
              <Line type="monotone" name="7-day average" dataKey="average" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="5 4" dot={false} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
