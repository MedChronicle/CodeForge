import { useMemo, useState, type KeyboardEvent } from 'react';

export interface StreakHeatmapProps {
  data: { date: string; solved: number }[];
  /** How many days to show. */
  days?: number;
  /** Last day shown, as YYYY-MM-DD. Defaults to today in the user's timezone. */
  endDate?: string;
}

const DAY = 86_400_000;
const LEVELS = ['bg-white/[.07]', 'bg-mint/30', 'bg-mint/60', 'bg-mint'];

// Calendar arithmetic is done in UTC so timezones and DST can't shift a day.
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toKey = (time: number) => new Date(time).toISOString().slice(0, 10);

function localToday() {
  const now = new Date();
  return toKey(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' });

function buildHeatmap(data: StreakHeatmapProps['data'], count: number, end: string) {
  const solvedByDate = new Map<string, number>();
  for (const { date, solved } of data) {
    const key = date.slice(0, 10);
    solvedByDate.set(key, (solvedByDate.get(key) ?? 0) + solved);
  }

  // Every day in range, including ones with no data.
  const endTime = toTime(end);
  const cells = Array.from({ length: count }, (_, index) => {
    const time = endTime - (count - 1 - index) * DAY;
    const date = toKey(time);
    return { date, time, solved: solvedByDate.get(date) ?? 0 };
  });

  let run = 0;
  let longest = 0;
  for (const cell of cells) {
    run = cell.solved > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  // An unsolved last day doesn't break the streak yet: there's still time.
  let index = cells.length - 1;
  if (index >= 0 && cells[index].solved === 0) index--;
  let current = 0;
  while (index >= 0 && cells[index].solved > 0) {
    current++;
    index--;
  }

  return {
    cells,
    current,
    longest,
    total: cells.reduce((sum, cell) => sum + cell.solved, 0),
    active: cells.filter((cell) => cell.solved > 0).length,
    // Blank squares so each column is one week, Sunday at the top.
    offset: cells.length ? new Date(cells[0].time).getUTCDay() : 0,
  };
}

export function StreakHeatmap({ data, days = 98, endDate }: StreakHeatmapProps) {
  const end = endDate ?? localToday();
  const count = Math.max(1, Math.floor(days));
  const { cells, current, longest, total, active, offset } = useMemo(
    () => buildHeatmap(data, count, end),
    [data, count, end],
  );
  const [selected, setSelected] = useState<string | null>(null);

  const focused = cells.find((cell) => cell.date === selected) ?? cells[cells.length - 1];
  const columns = Math.ceil((offset + cells.length) / 7);

  // One Tab stop for the whole grid; arrow keys move between days.
  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const next = cells[cells.indexOf(focused) + step];
    if (!next) return;
    setSelected(next.date);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-date="${next.date}"]`)?.focus();
  };

  const stats = [
    ['Solved', total],
    ['Active days', active],
    ['Current streak', current],
    ['Best streak', longest],
  ] as const;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto pb-1">
        <div className="inline-block">
          <div aria-hidden="true" className="mb-1 flex gap-1 text-[10px] text-slate-500">
            {Array.from({ length: columns }, (_, column) => {
              const week = cells.slice(Math.max(0, column * 7 - offset), (column + 1) * 7 - offset);
              const first = week.find((cell) => cell.date.endsWith('-01'));
              return (
                <span key={column} className="w-3.5 whitespace-nowrap">
                  {first ? monthFormat.format(first.time) : ''}
                </span>
              );
            })}
          </div>

          <div role="group" aria-label="Daily solved problems" onKeyDown={handleKey} className="grid grid-flow-col grid-rows-7 gap-1">
            {Array.from({ length: offset }, (_, index) => (
              <span key={index} className="h-3.5 w-3.5" />
            ))}
            {cells.map((cell) => {
              const label = `${dayFormat.format(cell.time)}: ${cell.solved} solved`;
              return (
                <button
                  key={cell.date}
                  type="button"
                  data-date={cell.date}
                  title={label}
                  aria-label={label}
                  tabIndex={cell === focused ? 0 : -1}
                  onClick={() => setSelected(cell.date)}
                  onFocus={() => setSelected(cell.date)}
                  className={`h-3.5 w-3.5 rounded-sm transition hover:ring-1 hover:ring-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    LEVELS[Math.max(0, Math.min(3, Math.floor(cell.solved)))]
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span aria-live="polite">{`${dayFormat.format(focused.time)}: ${focused.solved} solved`}</span>
        <span aria-hidden="true" className="flex items-center gap-1">
          Less
          {LEVELS.map((level) => (
            <span key={level} className={`h-3 w-3 rounded-sm ${level}`} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
