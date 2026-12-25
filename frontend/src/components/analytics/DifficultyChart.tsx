import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';

// Colour follows the difficulty name, not its position in the data.
const COLORS: Record<string, string> = { easy: '#34d399', medium: '#fbbf24', hard: '#fb7185' };
const ORDER = ['easy', 'medium', 'hard'];
const OTHER = '#64748b';

export interface DifficultyChartProps {
  data: { difficulty: string; count: number }[];
  /** Makes the legend rows open something, e.g. a filtered problem list. */
  onSelect?: (difficulty: string) => void;
}

/** Merges "Easy"/"easy" duplicates and sorts Easy, Medium, Hard, then the rest. */
function normalise(data: DifficultyChartProps['data']) {
  const totals = new Map<string, number>();
  for (const { difficulty, count } of data) {
    const key = difficulty.trim().toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + Math.max(0, count || 0));
  }
  const rank = (key: string) => (ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length);
  return Array.from(totals, ([key, count]) => ({
    key,
    name: key.charAt(0).toUpperCase() + key.slice(1),
    count,
    color: COLORS[key] ?? OTHER,
  })).sort((a, b) => rank(a.key) - rank(b.key));
}

export function DifficultyChart({ data, onSelect }: DifficultyChartProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const items = normalise(data);
  const total = items.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return <div className="flex h-64 items-center justify-center text-sm text-slate-500">No problems solved yet.</div>;
  }

  const slices = items.filter((item) => item.count > 0);
  const active = items.find((item) => item.key === activeKey);
  const share = (count: number) => `${Math.round((count / total) * 100)}%`;

  return (
    <div className="w-full">
      <div className="relative h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="count"
              nameKey="name"
              innerRadius={66}
              outerRadius={92}
              paddingAngle={slices.length > 1 ? 4 : 0}
              cornerRadius={5}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              onMouseEnter={(_, index) => setActiveKey(slices[index]?.key ?? null)}
              onMouseLeave={() => setActiveKey(null)}
            >
              {slices.map((item) => (
                <Cell key={item.key} fill={item.color} fillOpacity={!active || active.key === item.key ? 1 : 0.3} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold tabular-nums">{active ? active.count : total}</span>
          <span className="text-xs text-slate-500">{active ? `${active.name} · ${share(active.count)}` : 'solved'}</span>
        </div>
      </div>

      <ul className="flex flex-wrap justify-center gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              aria-label={`${item.name}: ${item.count} solved, ${share(item.count)}`}
              onClick={() => onSelect?.(item.key)}
              onMouseEnter={() => setActiveKey(item.key)}
              onMouseLeave={() => setActiveKey(null)}
              onFocus={() => setActiveKey(item.key)}
              onBlur={() => setActiveKey(null)}
              className="flex items-center gap-2 rounded-lg border border-white/[.08] px-3 py-1.5 text-xs text-slate-300 hover:bg-white/[.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
              {item.name}
              <span className="tabular-nums text-slate-500">{item.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
