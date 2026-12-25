import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

// Keeps the 3D code out of the initial bundle, as long as nothing else imports it statically.
const HeroScene = lazy(() => import('../three/HeroScene').then((module) => ({ default: module.HeroScene })));

const DESKTOP = '(min-width: 1024px)';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}

/** Static artwork: shown while loading, with reduced motion, or if the 3D scene fails. */
function ScenePlaceholder() {
  return (
    <div className="relative flex h-full min-h-[24rem] items-center justify-center overflow-hidden rounded-3xl border border-white/[.08] bg-white/[.02]">
      <div className="absolute h-72 w-72 rounded-full bg-violet/25 blur-3xl" />
      <div className="absolute h-48 w-48 translate-x-24 translate-y-20 rounded-full bg-cyan/20 blur-3xl" />
      <Sparkles size={48} className="relative text-violet" />
    </div>
  );
}

/** A missing WebGL context or failed download must not take down the login form. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <ScenePlaceholder /> : this.props.children;
  }
}

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  // Not just hidden with CSS: on small screens the scene is never mounted or downloaded.
  const isDesktop = useMediaQuery(DESKTOP);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · AlgoForge`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <div className="min-h-screen bg-ink text-white">
      <div className="mx-auto grid min-h-screen max-w-7xl lg:grid-cols-[.9fr_1.1fr]">
        <div className="flex flex-col justify-between p-6 sm:p-10">
          <Link
            to="/"
            className="flex w-fit items-center gap-2 rounded-lg text-sm text-slate-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to landing
          </Link>

          <motion.main
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="mx-auto w-full max-w-md py-16"
          >
            <div className="mb-8 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet shadow-neon">
                <Sparkles size={20} aria-hidden="true" />
              </div>
              <span className="font-display text-xl font-bold">AlgoForge</span>
            </div>
            <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
            <p className="mt-4 text-slate-400">{subtitle}</p>
            <div className="mt-9">{children}</div>
          </motion.main>

          <p className="text-xs text-slate-600">Built for deliberate practice, not endless tabs.</p>
        </div>

        {isDesktop && (
          <div aria-hidden="true" className="p-6">
            {reduceMotion ? (
              <ScenePlaceholder />
            ) : (
              <SceneBoundary>
                <Suspense fallback={<ScenePlaceholder />}>
                  <HeroScene />
                </Suspense>
              </SceneBoundary>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
