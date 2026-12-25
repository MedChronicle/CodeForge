import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

const pages = [
  { to: '/app', label: 'Command Center', keywords: 'home dashboard' },
  { to: '/app/sheet', label: 'Practice Sheet', keywords: 'problems questions' },
  { to: '/app/a2z', label: 'A2Z Roadmap', keywords: 'path plan' },
  { to: '/app/revision', label: 'Revision Queue', keywords: 'review due' },
  { to: '/app/resources', label: 'Knowledge Base', keywords: 'notes docs' },
];
const adminPage = { to: '/app/admin', label: 'Admin studio', keywords: 'manage' };

/** Mount this only while open, so the query resets each time. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const isAdmin = useAuthStore((state) => state.user?.is_admin);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const term = query.trim().toLowerCase();
  const results = (isAdmin ? [...pages, adminPage] : pages).filter((page) =>
    `${page.label} ${page.keywords}`.toLowerCase().includes(term),
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!results.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (index + step + results.length) % results.length);
    } else if (event.key === 'Enter' && results[active]) {
      event.preventDefault();
      go(results[active].to);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search pages"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="mt-[15vh] w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-white/[.1] bg-ink p-0 text-white shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-center gap-3 border-b border-white/[.08] px-4">
        <Search size={18} className="text-slate-500" />
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="command-results"
          aria-activedescendant={results[active] ? `command-${active}` : undefined}
          aria-label="Search pages"
          placeholder="Jump to…"
          className="w-full bg-transparent py-4 text-sm outline-none placeholder:text-slate-500"
        />
      </div>
      <ul id="command-results" role="listbox" className="max-h-72 overflow-y-auto p-2">
        {results.map((page, index) => (
          <li
            key={page.to}
            id={`command-${index}`}
            role="option"
            aria-selected={index === active}
            onMouseMove={() => setActive(index)}
            onClick={() => go(page.to)}
            className={`cursor-pointer rounded-xl px-3 py-3 text-sm ${
              index === active ? 'bg-violet/15 text-white' : 'text-slate-400'
            }`}
          >
            {page.label}
          </li>
        ))}
      </ul>
      {!results.length && <p className="px-4 pb-5 text-center text-sm text-slate-500">No matching pages.</p>}
    </dialog>
  );
}
