import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Bell, CheckCheck, Flame, Menu, Moon, Search, Sun } from 'lucide-react';
import { usePreferencesStore } from '../../store/preferencesStore';
import { useAuthStore } from '../../store/authStore';

export interface TopbarNotification {
  id: string;
  title: string;
  description?: string;
  time: string;
  read: boolean;
}

export interface TopbarProps {
  onMenu?: () => void;
  /** Opens your search or command palette. The search button is hidden without it. */
  onSearch?: () => void;
  notifications?: TopbarNotification[];
  onNotificationClick?: (id: string) => void;
  onMarkAllRead?: () => void;
}

const iconButton =
  'rounded-xl p-2.5 text-slate-400 transition hover:bg-white/[.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint/70';

/** True once the page has scrolled past the threshold. */
function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [threshold]);

  return scrolled;
}

/** Ctrl+K / Cmd+K opens search. */
function useSearchShortcut(onSearch?: () => void) {
  useEffect(() => {
    if (!onSearch) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onSearch();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onSearch]);
}

interface PopoverProps {
  label: string;
  triggerClassName: string;
  trigger: ReactNode;
  panelClassName?: string;
  children: ReactNode;
}

/** Disclosure panel that closes on outside click, focus leaving, or Escape. */
function Popover({ label, triggerClassName, trigger, panelClassName = 'w-72', children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('focusin', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('focusin', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, close]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={label}
          className={`absolute right-0 top-full mt-2 max-w-[calc(100vw-2.5rem)] rounded-2xl border border-white/[.08] bg-ink p-2 shadow-2xl ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function Topbar({
  onMenu,
  onSearch,
  notifications = [],
  onNotificationClick,
  onMarkAllRead,
}: TopbarProps) {
  // Separate selectors so unrelated store changes don't re-render the bar.
  const theme = usePreferencesStore((state) => state.theme);
  const toggleTheme = usePreferencesStore((state) => state.toggleTheme);
  const streak = useAuthStore((state) => state.profile?.current_streak ?? 0);
  const scrolled = useScrolled();
  useSearchShortcut(onSearch);

  const unread = notifications.filter((item) => !item.read).length;
  const nextMilestone = (Math.floor(streak / 7) + 1) * 7;
  const weekProgress = ((streak % 7) / 7) * 100;
  const themeLabel = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <header
      className={`sticky top-0 z-20 flex h-20 items-center justify-between gap-3 border-b px-5 backdrop-blur-xl transition-all duration-300 lg:px-8 ${
        scrolled ? 'border-white/[.12] bg-ink/90 shadow-lg shadow-black/20' : 'border-white/[.08] bg-ink/70'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={onMenu} className={`${iconButton} lg:hidden`} aria-label="Open navigation">
          <Menu size={20} />
        </button>
        <div className="truncate text-xs font-semibold uppercase tracking-[.22em] text-slate-500">
          Your next edge
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onSearch && (
          <button type="button" onClick={onSearch} className={`${iconButton} flex items-center gap-2`} aria-label="Search">
            <Search size={18} />
            <kbd className="hidden rounded border border-white/[.1] px-1.5 text-[10px] md:inline">Ctrl / ⌘ K</kbd>
          </button>
        )}

        <Popover
          label={`${streak} day streak`}
          triggerClassName="flex items-center gap-2 rounded-xl border border-white/[.08] bg-white/[.04] px-3 py-2 text-xs text-slate-400 transition hover:border-mint/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint/70"
          trigger={
            <>
              <span
                className={`h-2 w-2 rounded-full ${
                  streak > 0 ? 'bg-mint shadow-[0_0_12px_#34d399] motion-safe:animate-pulse' : 'bg-slate-600'
                }`}
              />
              <span className="whitespace-nowrap">
                {streak}
                <span className="hidden sm:inline"> day signal</span>
              </span>
            </>
          }
        >
          <div className="p-2 text-sm text-slate-300">
            <div className="flex items-center gap-2 font-semibold">
              <Flame size={16} className="text-mint" />
              {streak > 0 ? `${streak} day streak` : 'No streak yet'}
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[.08]"
              role="progressbar"
              aria-label="Progress to next weekly milestone"
              aria-valuemin={0}
              aria-valuemax={7}
              aria-valuenow={streak % 7}
            >
              <div className="h-full rounded-full bg-mint transition-all" style={{ width: `${weekProgress}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {nextMilestone - streak} {nextMilestone - streak === 1 ? 'day' : 'days'} to your {nextMilestone} day mark
            </p>
          </div>
        </Popover>

        <Popover
          label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          triggerClassName={`${iconButton} relative`}
          panelClassName="w-80"
          trigger={
            <>
              <Bell size={18} />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-mint px-1 text-[10px] font-bold text-ink">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </>
          }
        >
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-sm font-semibold text-slate-300">Notifications</span>
            {unread > 0 && onMarkAllRead && (
              <button type="button" onClick={onMarkAllRead} className="flex items-center gap-1 text-xs text-mint hover:underline">
                <CheckCheck size={14} /> Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-slate-500">You're all caught up.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {notifications.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNotificationClick?.(item.id)}
                    className="flex w-full gap-3 rounded-xl p-2 text-left hover:bg-white/[.06] focus-visible:bg-white/[.06]"
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-mint'}`} />
                    <span className="min-w-0">
                      <span className="block text-sm text-slate-300">
                        {!item.read && <span className="sr-only">Unread: </span>}
                        {item.title}
                      </span>
                      {item.description && <span className="block text-xs text-slate-500">{item.description}</span>}
                      <span className="block text-[11px] text-slate-600">{item.time}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover>

        <button type="button" onClick={toggleTheme} className={iconButton} aria-label={themeLabel} title={themeLabel}>
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );
}
