import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../ui/Button';

export interface ProblemFilterState { search: string; topic: string; difficulty: string; status: string; }

interface ProblemFiltersProps {
  value: ProblemFilterState;
  topics: { slug: string; name: string }[];
  onChange: (next: ProblemFilterState) => void;
  debounceMs?: number;
}

const EMPTY_FILTERS: ProblemFilterState = { search: '', topic: '', difficulty: '', status: '' };

const DIFFICULTY_OPTIONS = ['Easy', 'Medium', 'Hard'].map((level) => ({ value: level, label: level }));

const STATUS_OPTIONS = [
  { value: 'todo', label: 'Todo' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'solved', label: 'Solved' },
  { value: 'revisit', label: 'Revisit' },
];

const CONTROL = 'rounded-xl border border-white/[.08] text-sm outline-none focus:border-violet';

function FilterSelect({ label, allLabel, value, options, onChange }: {
  label: string;
  allLabel: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${CONTROL} bg-panel px-3 py-2.5 text-slate-300`}>
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}

export function ProblemFilters({ value, topics, onChange, debounceMs = 300 }: ProblemFiltersProps) {
  const [draft, setDraft] = useState(value.search);
  const [syncedSearch, setSyncedSearch] = useState(value.search);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  // Follow changes made by the parent, such as restoring filters from the URL.
  if (value.search !== syncedSearch) {
    setSyncedSearch(value.search);
    setDraft(value.search);
  }

  // Lets the timer read the latest props without restarting on every parent render.
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });

  useEffect(() => {
    if (draft === value.search) return;
    const timer = setTimeout(() => latest.current.onChange({ ...latest.current.value, search: draft }), debounceMs);
    return () => clearTimeout(timer);
  }, [draft, value.search, debounceMs]);

  // Press "/" anywhere outside a form field to jump to search.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || target.closest?.('input, textarea, select')) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Includes any search text still waiting on the debounce.
  const update = (patch: Partial<ProblemFilterState>) => onChange({ ...value, search: draft, ...patch });

  const clearSearch = () => {
    setDraft('');
    update({ search: '' });
    inputRef.current?.focus();
  };

  const reset = () => {
    setDraft('');
    onChange(EMPTY_FILTERS);
  };

  const selectCount = [value.topic, value.difficulty, value.status].filter(Boolean).length;
  const hasFilters = selectCount > 0 || draft !== '';

  return (
    <div role="search" className="flex flex-col gap-3 rounded-2xl border border-white/[.08] bg-white/[.03] p-3 md:flex-row md:items-center">
      <div className="flex flex-1 items-center gap-2">
        <div className="relative flex-1">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            ref={inputRef}
            aria-label="Search problem titles"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') update({});
              if (e.key === 'Escape' && draft) clearSearch();
            }}
            placeholder="Search problem titles...  ( / )"
            className={`${CONTROL} w-full bg-black/10 py-2.5 pl-9 pr-9`}
          />
          {draft && (
            <button type="button" onClick={clearSearch} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-white">
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
        <Button type="button" variant="ghost" size="sm" className="md:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId} aria-label={`Filter options, ${selectCount} active`}>
          <SlidersHorizontal size={16} aria-hidden="true" />
          {selectCount > 0 && <span className="ml-1 text-xs">{selectCount}</span>}
        </Button>
      </div>

      <div id={panelId} className={`${open ? 'flex' : 'hidden'} flex-col gap-3 md:flex md:flex-row md:items-center`}>
        <FilterSelect label="Topic" allLabel="All topics" value={value.topic} options={topics.map((t) => ({ value: t.slug, label: t.name }))} onChange={(topic) => update({ topic })} />
        <FilterSelect label="Difficulty" allLabel="All levels" value={value.difficulty} options={DIFFICULTY_OPTIONS} onChange={(difficulty) => update({ difficulty })} />
        <FilterSelect label="Status" allLabel="Any status" value={value.status} options={STATUS_OPTIONS} onChange={(status) => update({ status })} />
      </div>

      {hasFilters && (
        <Button type="button" variant="ghost" size="sm" onClick={reset}>Reset</Button>
      )}
    </div>
  );
}
