import { Suspense, lazy, memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  BrainCircuit,
  CalendarCheck2,
  CheckCircle2,
  Flame,
  Layers3,
  Menu,
  Sparkles,
  Target,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

// The 3D scene is heavy (three.js). Load it after first paint, not in the main bundle.
const HeroScene = lazy(() => import('../components/three/HeroScene').then((m) => ({ default: m.HeroScene })));

gsap.registerPlugin(ScrollTrigger);

/* ------------------------------------------------------------------ */
/* Content                                                              */
/* ------------------------------------------------------------------ */

const NAV_LINKS = [
  { href: '#why', label: 'Why AlgoForge' },
  { href: '#loop', label: 'The loop' },
  { href: '#signal', label: 'The signal' },
] as const;

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: BrainCircuit, title: 'Adaptive by design', text: 'Your sheet responds to the way you solve, not just the topics you claim to know.' },
  { icon: CalendarCheck2, title: 'A plan you can keep', text: 'Every session is sized to your time and sequenced around real prerequisites.' },
  { icon: Target, title: 'Practice with intent', text: 'A zone-of-proximal-development recommender keeps your next problem challenging but reachable.' },
];

const STATS = [
  { value: 18, label: 'topic constellations' },
  { value: 180, label: 'metadata-rich problems' },
  { value: 7, label: 'supported languages' },
  { value: 1, label: 'clear next move' },
];

const LOOP_STEPS = [
  { number: '01', title: 'Assess', text: 'Tell us what feels solid and what still feels foggy.' },
  { number: '02', title: 'Forge', text: 'Get a day-wise plan that respects prerequisites and your clock.' },
  { number: '03', title: 'Solve', text: 'Track status, notes, language, and the moments you needed help.' },
  { number: '04', title: 'Adapt', text: 'Revisit at the right interval and let the recommender re-rank.' },
];

const TRUST_POINTS = ['180 curated problems', 'SM-2 revision loop', 'No problem statements copied'];

/* ------------------------------------------------------------------ */
/* Hooks                                                                */
/* ------------------------------------------------------------------ */

/** True once the page has scrolled past `offset` px (drives the header style). */
function useScrolled(offset = 12) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > offset);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [offset]);
  return scrolled;
}

/**
 * Scroll-reveal + stat animation, scoped to the page root.
 * gsap.matchMedia lets us skip all motion for people who prefer reduced motion.
 */
function useLandingAnimations(scope: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!scope.current) return;
    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el) => {
          gsap.fromTo(
            el,
            { opacity: 0, y: 24 },
            { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 85%', once: true } },
          );
        });

        gsap.fromTo(
          '[data-stat]',
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, stagger: 0.12, duration: 0.6, scrollTrigger: { trigger: '[data-stats]', start: 'top 90%', once: true } },
        );

        // Count each stat up from 0 when the row scrolls into view.
        gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
          const target = Number(el.dataset.count);
          const counter = { value: 0 };
          gsap.to(counter, {
            value: target,
            duration: 1.4,
            ease: 'power1.out',
            scrollTrigger: { trigger: el, start: 'top 90%', once: true },
            onUpdate: () => {
              el.textContent = String(Math.round(counter.value));
            },
          });
        });
      }, scope);

      return () => ctx.revert();
    });

    return () => mm.revert();
  }, [scope]);
}

/* ------------------------------------------------------------------ */
/* Pieces                                                               */
/* ------------------------------------------------------------------ */

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, delay },
});

function SiteHeader() {
  const scrolled = useScrolled();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <header
      className={`fixed left-0 right-0 top-0 z-30 border-b backdrop-blur-xl transition-colors duration-300 ${
        scrolled || menuOpen ? 'border-white/[.08] bg-ink/80' : 'border-white/[.04] bg-ink/30'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
        <Link to="/" className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet shadow-neon">
            <Sparkles size={17} />
          </span>
          <span className="font-display font-bold tracking-tight">AlgoForge</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-slate-400 md:flex">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition hover:text-white">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link to="/login" className="hidden px-3 py-2 text-sm text-slate-300 hover:text-white sm:block">
            Sign in
          </Link>
          <Link to="/register">
            <Button size="sm">
              Start forging <ArrowRight size={15} />
            </Button>
          </Link>
          <button
            type="button"
            className="ml-1 rounded-lg p-2 text-slate-300 hover:bg-white/5 md:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-white/[.06] px-5 py-4 md:hidden">
          <ul className="space-y-1 text-sm">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} onClick={() => setMenuOpen(false)} className="block rounded-lg px-3 py-3 text-slate-300 hover:bg-white/5 hover:text-white">
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <Link to="/login" className="block rounded-lg px-3 py-3 text-slate-300 hover:bg-white/5 hover:text-white">
                Sign in
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 28, restDelta: 0.001 });
  return <motion.div aria-hidden className="fixed left-0 right-0 top-0 z-40 h-0.5 origin-left bg-gradient-to-r from-violet via-cyan to-mint" style={{ scaleX }} />;
}

const FeatureCard = memo(function FeatureCard({ icon: Icon, title, text, index }: { icon: LucideIcon; title: string; text: string; index: number }) {
  return (
    <Card data-reveal className="group relative overflow-hidden p-7 transition hover:-translate-y-1 hover:border-violet/30">
      <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet/15 text-violet group-hover:bg-violet group-hover:text-white">
        <Icon size={23} />
      </div>
      <div className="mb-3 font-display text-xl font-semibold">
        0{index + 1} / {title}
      </div>
      <p className="text-sm leading-7 text-slate-400">{text}</p>
    </Card>
  );
});

function HeroVisual() {
  return (
    <div className="relative">
      <div className="absolute -inset-5 rounded-[2.5rem] bg-violet/10 blur-3xl" />
      <Suspense fallback={<div className="aspect-square w-full animate-pulse rounded-[2rem] bg-white/[.03]" aria-hidden />}>
        <HeroScene />
      </Suspense>
      <div className="absolute -bottom-5 -left-4 hidden rounded-2xl border border-white/10 bg-panel/85 p-4 shadow-neon backdrop-blur-xl sm:block">
        <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
          <Flame size={14} className="text-amber" />
          Momentum signal
        </div>
        <div className="font-display text-2xl font-semibold">
          +34 XP <span className="text-xs font-normal text-mint">today</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  useLandingAnimations(rootRef);

  // Entrance animations are skipped entirely when the user prefers reduced motion.
  const entrance = (delay: number) => (reduceMotion ? {} : fadeUp(delay));

  return (
    <div ref={rootRef} className="min-h-screen overflow-hidden bg-ink text-white" style={{ scrollBehavior: 'smooth' }}>
      <ScrollProgress />
      <SiteHeader />

      <main>
        {/* Hero */}
        <section className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-5 pb-16 pt-32 lg:grid-cols-[1.05fr_.95fr] lg:px-8">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-mesh opacity-90" />
          <div>
            <motion.div {...entrance(0)} className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan/20 bg-cyan/10 px-3 py-1.5 text-xs font-semibold text-cyan">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan shadow-[0_0_12px_#22d3ee]" />
              Your next problem, intelligently chosen
            </motion.div>

            <motion.h1 {...entrance(0.08)} className="max-w-3xl font-display text-5xl font-bold leading-[.98] tracking-[-.055em] sm:text-7xl">
              Forge the kind of{' '}
              <span className="bg-gradient-to-r from-violet via-cyan to-mint bg-clip-text text-transparent">algorithmic edge</span> that compounds.
            </motion.h1>

            <motion.p {...entrance(0.16)} className="mt-7 max-w-xl text-base leading-8 text-slate-400 sm:text-lg">
              AlgoForge turns your current skill, your goal, and the time you actually have into a living DSA sheet that gets smarter every time you solve.
            </motion.p>

            <motion.div {...entrance(0.24)} className="mt-9 flex flex-wrap gap-3">
              <Link to="/register">
                <Button size="lg">
                  Build my sheet <ArrowRight size={17} />
                </Button>
              </Link>
              <a href="#loop">
                <Button size="lg" variant="secondary">
                  See how it works
                </Button>
              </a>
            </motion.div>

            <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-xs text-slate-500">
              {TRUST_POINTS.map((point) => (
                <li key={point} className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-mint" />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <HeroVisual />
        </section>

        {/* Stats */}
        <section data-stats className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-5 pb-24 sm:grid-cols-4 lg:px-8">
          {STATS.map((stat) => (
            <div key={stat.label} data-stat className="glass rounded-2xl p-5">
              <div className="font-display text-3xl font-bold tabular-nums">
                {/* Server/no-JS value is the real number; GSAP animates it from 0. */}
                <span data-count={stat.value}>{stat.value}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{stat.label}</div>
            </div>
          ))}
        </section>

        {/* Why */}
        <section id="why" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-24 lg:px-8">
          <div data-reveal className="max-w-2xl">
            <div className="mb-4 text-xs font-bold uppercase tracking-[.25em] text-violet">The difference</div>
            <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">A sheet that pays attention.</h2>
            <p className="mt-5 text-slate-400">
              Static lists are useful once. A deliberate practice system keeps the signal alive: where you are, what is due, and which challenge earns the next bit of confidence.
            </p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {FEATURES.map((feature, index) => (
              <FeatureCard key={feature.title} {...feature} index={index} />
            ))}
          </div>
        </section>

        {/* Loop */}
        <section id="loop" className="scroll-mt-20 border-y border-white/[.07] bg-white/[.02] px-5 py-24 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div data-reveal className="grid gap-10 lg:grid-cols-[.7fr_1.3fr] lg:items-end">
              <div>
                <div className="mb-4 text-xs font-bold uppercase tracking-[.25em] text-cyan">The practice loop</div>
                <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Small reps. Compounding clarity.</h2>
              </div>
              <p className="max-w-xl text-sm leading-7 text-slate-400">
                Every solved problem updates your mastery signal, streak, XP, and revision schedule. The next day is not a reset; it is a continuation.
              </p>
            </div>
            <ol className="mt-12 grid gap-4 md:grid-cols-4">
              {LOOP_STEPS.map((step) => (
                <li data-reveal key={step.number} className="border-l border-white/10 pl-5">
                  <div className="font-mono text-xs text-violet">{step.number}</div>
                  <div className="mt-4 font-display text-xl font-semibold">{step.title}</div>
                  <p className="mt-3 text-sm leading-6 text-slate-500">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Signal */}
        <section id="signal" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-24 lg:px-8">
          <div data-reveal className="gradient-border grid gap-10 overflow-hidden rounded-[2rem] bg-panel p-8 sm:p-12 lg:grid-cols-[1fr_.7fr] lg:items-center">
            <div>
              <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-mint">
                <Zap size={15} /> The signal
              </div>
              <h2 className="max-w-2xl font-display text-4xl font-bold tracking-tight sm:text-5xl">Stop asking “what should I solve?”</h2>
              <p className="mt-5 max-w-xl leading-8 text-slate-400">
                Start each session with a focused queue: one stretch problem, one confidence win, and whatever your memory says is due.
              </p>
              <Link to="/register" className="mt-8 inline-flex">
                <Button size="lg">
                  Enter the forge <ArrowRight size={17} />
                </Button>
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[.04] p-5">
                <Layers3 className="text-violet" />
                <div className="mt-8 font-display text-2xl font-semibold">ZPD</div>
                <p className="mt-2 text-xs leading-5 text-slate-500">Challenge calibrated to your current edge.</p>
              </div>
              <div className="mt-8 rounded-2xl border border-white/10 bg-white/[.04] p-5">
                <CalendarCheck2 className="text-cyan" />
                <div className="mt-8 font-display text-2xl font-semibold">SM-2</div>
                <p className="mt-2 text-xs leading-5 text-slate-500">Reviews scheduled before you forget.</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[.07] px-5 py-8 text-center text-xs text-slate-600">
        AlgoForge · deliberate practice for ambitious engineers
      </footer>
    </div>
  );
}
