import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3, BookOpen, Boxes, CalendarClock, LogOut, Map, PanelLeftClose, PanelLeftOpen,
  ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuthStore } from '../../store/authStore';

const links = [
  { to: '/app', label: 'Command Center', icon: BarChart3 },
  { to: '/app/sheet', label: 'Practice Sheet', icon: Boxes },
  { to: '/app/a2z', label: 'A2Z Roadmap', icon: Map },
  { to: '/app/revision', label: 'Revision Queue', icon: CalendarClock },
  { to: '/app/resources', label: 'Knowledge Base', icon: BookOpen },
];

const adminLink = { to: '/app/admin', label: 'Admin studio', icon: ShieldCheck };
const STORAGE_KEY = 'algoforge:sidebar-collapsed';
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet';

export interface SidebarProps {
  /** Controls the drawer on small screens. */
  mobileOpen?: boolean;
  onClose?: () => void;
  /** Number of revision items due, shown as a badge. */
  revisionCount?: number;
}

/** Collapsed state that survives reloads. Storage can be unavailable, so guard it. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // Not critical: the preference just won't persist.
    }
  }, [collapsed]);

  return [collapsed, () => setCollapsed((value) => !value)] as const;
}

interface ContentProps {
  collapsed?: boolean;
  revisionCount: number;
  onNavigate?: () => void;
}

function SidebarContent({ collapsed = false, revisionCount, onNavigate }: ContentProps) {
  const user = useAuthStore((state) => state.user);
  const signOut = useAuthStore((state) => state.signOut);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);

  const name = user?.display_name || user?.email || 'User';

  const handleSignOut = async () => {
    setSigningOut(true);
    setError(false);
    try {
      await signOut();
    } catch {
      setError(true);
    } finally {
      setSigningOut(false);
    }
  };

  const renderLink = ({ to, label, icon: Icon }: (typeof links)[number]) => {
    const badge = to === '/app/revision' && revisionCount > 0 ? revisionCount : 0;
    const badgeText = badge > 99 ? '99+' : badge;

    return (
      <li key={to}>
        <NavLink
          to={to}
          end={to === '/app'}
          onClick={onNavigate}
          title={collapsed ? label : undefined}
          aria-label={badge ? `${label}, ${badge} due` : label}
          className={({ isActive }) =>
            cn(
              'relative flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition',
              focusRing,
              collapsed && 'justify-center',
              isActive
                ? 'bg-violet/15 text-white shadow-[inset_2px_0_0_#8b5cf6]'
                : 'text-slate-400 hover:bg-white/[.05] hover:text-white',
            )
          }
        >
          <Icon size={18} className="shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
          {badge > 0 && (
            <span
              className={cn(
                'rounded-full bg-violet px-1.5 text-[10px] font-bold text-white',
                collapsed ? 'absolute right-1 top-1' : 'ml-auto',
              )}
            >
              {badgeText}
            </span>
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <>
      <div className={cn('mb-10 flex items-center gap-3', collapsed ? 'justify-center' : 'px-2')}>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet shadow-neon">
          <Sparkles size={20} />
        </div>
        {!collapsed && (
          <div>
            <div className="font-display text-lg font-bold">AlgoForge</div>
            <div className="text-[10px] uppercase tracking-[.25em] text-slate-500">adaptive DSA</div>
          </div>
        )}
      </div>

      <nav aria-label="Main">
        <ul className="space-y-1">{links.map(renderLink)}</ul>
        {/* Hiding the link is cosmetic; protect the admin route and API separately. */}
        {user?.is_admin && <ul className="mt-6 border-t border-white/[.08] pt-4">{renderLink(adminLink)}</ul>}
      </nav>

      <div className="mt-auto pt-8">
        <div
          className={cn(
            'mb-3 flex items-center gap-3',
            !collapsed && 'rounded-2xl border border-white/[.08] bg-white/[.03] p-3',
            collapsed && 'justify-center',
          )}
          title={collapsed ? name : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet to-cyan font-bold">
            {name.charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{name}</div>
              <div className="truncate text-xs text-slate-500">{user?.email}</div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          aria-label="Sign out"
          title={collapsed ? 'Sign out' : undefined}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-400 transition hover:bg-coral/10 hover:text-coral disabled:opacity-50',
            focusRing,
            collapsed && 'justify-center',
          )}
        >
          <LogOut size={17} className="shrink-0" />
          {!collapsed && (signingOut ? 'Signing out…' : 'Sign out')}
        </button>
        {error && (
          <p role="alert" className="mt-2 text-center text-xs text-coral">
            {collapsed ? 'Failed' : 'Sign out failed. Try again.'}
          </p>
        )}
      </div>
    </>
  );
}

export function Sidebar({ mobileOpen = false, onClose, revisionCount = 0 }: SidebarProps) {
  const [collapsed, toggleCollapsed] = useCollapsed();
  const dialogRef = useRef<HTMLDialogElement>(null);

  // A modal <dialog> traps focus, closes on Escape and restores focus for us.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !mobileOpen) return;

    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Close the drawer if the window grows to desktop size.
    const desktop = window.matchMedia('(min-width: 1024px)');
    const handleResize = () => {
      if (desktop.matches) onClose?.();
    };
    desktop.addEventListener('change', handleResize);

    return () => {
      desktop.removeEventListener('change', handleResize);
      document.body.style.overflow = previousOverflow;
      dialog.close();
    };
  }, [mobileOpen, onClose]);

  return (
    <>
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto border-r border-white/[.08] bg-black/10 py-6 transition-[width] duration-300 lg:flex',
          collapsed ? 'w-20 px-3' : 'w-72 px-5',
        )}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          className={cn(
            'mb-4 rounded-lg p-2 text-slate-500 hover:bg-white/[.06] hover:text-white',
            focusRing,
            collapsed ? 'self-center' : 'self-end',
          )}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <SidebarContent collapsed={collapsed} revisionCount={revisionCount} />
      </aside>

      <dialog
        ref={dialogRef}
        aria-label="Navigation"
        onCancel={(event) => {
          event.preventDefault();
          onClose?.();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose?.();
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-white/[.08] bg-ink p-0 text-white backdrop:bg-black/60 lg:hidden"
      >
        {mobileOpen && (
          <div className="flex min-h-full flex-col px-5 py-6">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className={cn('mb-4 self-end rounded-lg p-2 text-slate-400 hover:bg-white/[.06]', focusRing)}
            >
              <X size={18} />
            </button>
            <SidebarContent revisionCount={revisionCount} onNavigate={onClose} />
          </div>
        )}
      </dialog>
    </>
  );
}
