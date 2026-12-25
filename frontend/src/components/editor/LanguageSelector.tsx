import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Code2 } from 'lucide-react';
import { LANGUAGE_LABELS } from '../../lib/constants';
import { usePreferencesStore } from '../../store/preferencesStore';

const labelFor = (value: string) => LANGUAGE_LABELS[value] ?? value;

/**
 * The language actually shown for these options. The saved preference is not
 * overwritten, so it comes back on problems that support it. Use this hook
 * wherever code is rendered so it always matches the selector.
 */
export function useEffectiveLanguage(options: string[]) {
  const language = usePreferencesStore((state) => state.language);
  return options.includes(language) ? language : options[0] ?? 'python';
}

export function LanguageSelector({ options }: { options: string[] }) {
  const setLanguage = usePreferencesStore((state) => state.setLanguage);
  const selected = useEffectiveLanguage(options);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();
  const disabled = options.length === 0;

  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, id]);

  const openList = () => {
    setActive(Math.max(options.indexOf(selected), 0));
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const choose = (value: string) => {
    setLanguage(value);
    close();
  };

  const handleListKey = (event: KeyboardEvent) => {
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };

    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // don't also close a surrounding modal
      close();
    } else if (event.key === 'Tab') {
      close();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      // Type-ahead: "ja" jumps to Java or JavaScript.
      const now = Date.now();
      const previous = now - typed.current.at < 600 ? typed.current.text : '';
      const text = previous + event.key.toLowerCase();
      typed.current = { text, at: now };
      const match = options.findIndex((value) => labelFor(value).toLowerCase().startsWith(text));
      if (match >= 0) setActive(match);
    }
  };

  return (
    <div
      className="relative flex items-center gap-2 text-xs text-slate-500"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span id={`${id}-label`}>Language</span>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openList();
          }
        }}
        className="flex min-w-32 items-center gap-2 rounded-lg border border-white/10 bg-panel px-2.5 py-1.5 text-slate-200 transition hover:border-white/20 focus-visible:border-violet focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Code2 size={14} className="text-violet" />
        <span id={`${id}-value`} className="flex-1 text-left">
          {disabled ? 'None available' : labelFor(selected)}
        </span>
        <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && !disabled && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={handleListKey}
          className="absolute right-0 top-full z-30 mt-1 max-h-60 min-w-40 overflow-y-auto rounded-xl border border-white/10 bg-panel p-1 shadow-2xl outline-none"
        >
          {options.map((value, index) => (
            <li
              key={value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={value === selected}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActive(index)}
              onClick={() => choose(value)}
              className={`flex cursor-pointer items-center justify-between gap-4 rounded-lg px-2.5 py-2 ${
                index === active ? 'bg-violet/20 text-white' : 'text-slate-300'
              }`}
            >
              {labelFor(value)}
              {value === selected && <Check size={14} className="text-violet" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
