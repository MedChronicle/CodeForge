import { useState } from 'react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts';

type Topic = { topic: string; mastery: number };
type View = 'weakest' | 'strongest';

export interface MasteryRadarProps {
  data: Topic[];
  /** How many topics to plot. */
  limit?: number;
  /** Makes the topic rows clickable, e.g. to open practice for that topic. */
  onTopicSelect?: (topic: string) => void;
}

const titleCase = (slug: string) => slug.split('-').join(' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const shorten = (text: string) => (text.length > 14 ? `${text.slice(0, 13)}…` : text);
const percent = (value: number) => `${Math.round(value * 100)}%`;
const barColor = (value: number) => (value < 0.4 ? 'bg-coral' : value < 0.7 ? 'bg-violet' : 'bg-mint');

export function MasteryRadar({ data, limit = 8, onTopicSelect }: MasteryRadarProps) {
  const [view, setView] = useState<View>('weakest');

  // Mastery is a 0–1 fraction. Guard against bad values from the backend.
  const topics = data.map((item) => ({
    topic: item.topic,
    mastery: Number.isFinite(item.mastery) ? Math.min(1, Math.max(0, item.mastery)) : 0,
  }));

  if (!topics.length) {
    return <div className="flex h-72 items-center justify-center text-sm text-slate-500">Practise a topic to see your mastery.</div>;
  }

  const shown = [...topics]
    .sort((a, b) => (view === 'weakest' ? a.mastery - b.mastery : b.mastery - a.mastery))
    .slice(0, limit);
  const average = topics.reduce((sum, item) => sum + item.mastery, 0) / topics.length;

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-400">
          <span className="text-lg font-semibold tabular-nums text-violet">{percent(average)}</span> average across {topics.length}{' '}
          {topics.length === 1 ? 'topic' : 'topics'}
        </p>
        <div role="group" aria-label="Topics to show" className="flex rounded-lg border border-white/[.08] p-0.5">
          {(['weakest', 'strongest'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={`rounded-md px-2.5 py-1 text-xs capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet ${
                view === option ? 'bg-violet/20 text-white' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {/* A radar needs at least three axes to form a shape. */}
      {shown.length >= 3 && (
        <div className="h-72 w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={shown} outerRadius="68%">
              <PolarGrid stroke="rgba(255,255,255,.1)" />
              <PolarAngleAxis dataKey="topic" tick={{ fill: '#94a3b8', fontSize: 10 }} tickFormatter={(value) => shorten(titleCase(String(value)))} />
              <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
              <Radar name="Mastery" dataKey="mastery" stroke="#8b5cf6" strokeWidth={2} fill="#8b5cf6" fillOpacity={0.3} dot={{ r: 3, fill: '#8b5cf6' }} />
              <Tooltip
                labelFormatter={(value) => titleCase(String(value))}
                formatter={(value) => percent(Number(value))}
                contentStyle={{ background: '#111426', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, color: '#fff' }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      )}

      <ul className="space-y-1">
        {shown.map(({ topic, mastery }) => {
          const row = (
            <>
              <span className="w-32 shrink-0 truncate text-left text-slate-300">{titleCase(topic)}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[.07]">
                <span className={`block h-full rounded-full ${barColor(mastery)}`} style={{ width: percent(mastery) }} />
              </span>
              <span className="w-9 text-right tabular-nums text-slate-400">{percent(mastery)}</span>
            </>
          );
          return (
            <li key={topic}>
              {onTopicSelect ? (
                <button type="button" onClick={() => onTopicSelect(topic)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-xs hover:bg-white/[.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet">
                  {row}
                </button>
              ) : (
                <div className="flex items-center gap-3 px-2 py-1.5 text-xs">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
} 
