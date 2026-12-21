import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Clock3, Code2, Sparkles, Target } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/authApi';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { ONBOARDING_TOPICS } from '../types/onboarding';
import { useAuthStore } from '../store/authStore';
import { useOnboardingStore } from '../store/onboardingStore';
import { apiErrorMessage } from '../lib/utils';

/* ------------------------------------------------------------------ */
/* Static content                                                       */
/* ------------------------------------------------------------------ */

const TOTAL_STEPS = 4;

const LANGUAGES = [
  { value: 'python', label: 'Python' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'go', label: 'Go' },
  { value: 'csharp', label: 'C#' },
  { value: 'kotlin', label: 'Kotlin' },
] as const;

const GOALS = [
  { value: 'placements', label: 'Placement-ready', text: 'Build strong fundamentals for campus and product interviews.' },
  { value: 'faang', label: 'FAANG loops', text: 'Maximize pattern coverage and timed problem confidence.' },
  { value: 'competitive_programming', label: 'Competitive programming', text: 'Prioritize graphs, DP, math, and speed under pressure.' },
  { value: 'college_exams', label: 'College exams', text: 'Balance core concepts, explanations, and repeatable templates.' },
] as const;

const LEVELS = [
  { value: 'beginner', label: 'Starting out', text: 'Learning patterns for the first time.' },
  { value: 'intermediate', label: 'Building fluency', text: 'I can solve familiar patterns with some effort.' },
  { value: 'advanced', label: 'Sharpening edge', text: 'I want harder constraints and timed depth.' },
] as const;

const RATING_LABELS = ['Unrated', 'Brand new', 'Shaky', 'Okay', 'Solid', 'Fluent'];

const choiceClass = (selected: boolean, accent: 'violet' | 'mint' = 'violet') =>
  `rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 ${
    selected
      ? accent === 'mint'
        ? 'border-mint bg-mint/10'
        : 'border-violet bg-violet/15'
      : 'border-white/10 bg-white/[.03] hover:bg-white/[.06]'
  }`;

/* ------------------------------------------------------------------ */
/* Reusable pieces                                                      */
/* ------------------------------------------------------------------ */

/** Single-choice group with proper radio semantics. */
function RadioCards<T extends string>({
  label,
  options,
  value,
  onChange,
  accent,
  columns,
}: {
  label: string;
  options: readonly { value: T; label: string; text: string }[];
  value: string;
  onChange: (value: T) => void;
  accent?: 'violet' | 'mint';
  columns: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-3 ${columns}`}>
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={choiceClass(selected, accent)}
          >
            <div className="font-semibold">{option.label}</div>
            <div className="mt-2 text-xs leading-5 text-slate-500">{option.text}</div>
          </button>
        );
      })}
    </div>
  );
}

const RatingSlider = memo(function RatingSlider({ topic, value, onChange }: { topic: string; value: number; onChange: (topic: string, value: number) => void }) {
  const name = topic.replaceAll('-', ' ');
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="capitalize text-slate-300">{name}</span>
        <span className="font-mono text-xs text-cyan">
          {value}/5 · {RATING_LABELS[value]}
        </span>
      </div>
      <input
        aria-label={`${name} confidence`}
        aria-valuetext={`${value} of 5, ${RATING_LABELS[value]}`}
        type="range"
        min={0}
        max={5}
        step={1}
        value={value}
        onChange={(event) => onChange(topic, Number(event.target.value))}
        className="w-full accent-cyan"
      />
    </label>
  );
});

function SliderField({ label, unit, value, min, max, step, onChange }: { label: string; unit: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <div className="mt-3 flex items-center gap-3">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full accent-mint" />
        <output className="w-16 rounded-lg bg-white/[.06] px-2 py-2 text-center font-mono text-xs">
          {value}
          {unit}
        </output>
      </div>
    </label>
  );
}

function StepHeader({ icon, kicker, accent, title, children }: { icon: ReactNode; kicker: string; accent: string; title: string; children?: ReactNode }) {
  return (
    <>
      <div className={`mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] ${accent}`}>
        {icon} {kicker}
      </div>
      <h1 tabIndex={-1} data-step-heading className="font-display text-3xl font-bold outline-none">
        {title}
      </h1>
      {children}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function OnboardingPage() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const setProfile = useAuthStore((state) => state.setProfile);
  const {
    step, experience_level, self_ratings, preferred_languages, goal, timeline_days, daily_minutes,
    setField, setRating, toggleLanguage, next, previous,
  } = useOnboardingStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const previousStep = useRef(step);

  // Direction drives which way the step slides in/out.
  const direction = step >= previousStep.current ? 1 : -1;
  useEffect(() => {
    previousStep.current = step;
    // Move focus to the new step's heading so keyboard and screen-reader users land in the right place.
    containerRef.current?.querySelector<HTMLElement>('[data-step-heading]')?.focus({ preventScroll: true });
  }, [step]);

  const canContinue = step === 0 || step === 1 || (step === 2 && preferred_languages.length > 0) || (step === 3 && goal.length > 0);

  const finish = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const profile = await authApi.onboard({ experience_level, self_ratings, preferred_languages, goal, timeline_days, daily_minutes });
      setProfile(profile);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not forge your sheet yet.'));
    } finally {
      setLoading(false);
    }
  }, [loading, experience_level, self_ratings, preferred_languages, goal, timeline_days, daily_minutes, setProfile, navigate]);

  const isLast = step === TOTAL_STEPS - 1;
  const advance = useCallback(() => {
    if (!canContinue || loading) return;
    if (isLast) void finish();
    else next();
  }, [canContinue, loading, isLast, finish, next]);

  // Enter advances (except while a button/slider has focus and handles its own keys).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === 'Enter' && target.tagName !== 'BUTTON' && target.tagName !== 'A') {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance]);

  const ratedCount = useMemo(() => ONBOARDING_TOPICS.filter((t) => (self_ratings[t] ?? 0) > 0).length, [self_ratings]);
  const totalHours = Math.round((timeline_days * daily_minutes) / 60);
  const selectedGoal = GOALS.find((g) => g.value === goal);

  const slide = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, x: 18 * direction }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -18 * direction } };

  return (
    <div className="min-h-screen bg-ink px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet shadow-neon">
              <Sparkles size={18} />
            </div>
            <span className="font-display font-bold">AlgoForge</span>
          </div>
          <div className="text-sm text-slate-500" aria-live="polite">
            Calibration {step + 1} / {TOTAL_STEPS}
          </div>
        </div>

        <div className="mt-8">
          <ProgressBar value={(step + 1) / TOTAL_STEPS} color="bg-gradient-to-r from-violet to-cyan" />
        </div>

        <div ref={containerRef} className="mx-auto mt-14 max-w-3xl">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} {...slide} transition={{ duration: 0.25 }}>
              {step === 0 && (
                <Card className="p-8 sm:p-12">
                  <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet/15 text-violet">
                    <Sparkles />
                  </div>
                  <h1 tabIndex={-1} data-step-heading className="font-display text-4xl font-bold outline-none">
                    Let’s calibrate your forge.
                  </h1>
                  <p className="mt-4 max-w-xl leading-7 text-slate-400">There is no wrong answer here. Your first sheet is only as good as the signal you give it.</p>
                  <div className="mt-10">
                    <div className="mb-3 text-sm font-semibold">Where are you right now?</div>
                    <RadioCards label="Experience level" options={LEVELS} value={experience_level} onChange={(v) => setField('experience_level', v)} columns="sm:grid-cols-3" />
                  </div>
                </Card>
              )}

              {step === 1 && (
                <Card className="p-8 sm:p-12">
                  <div className="flex items-start justify-between gap-6">
                    <StepHeader icon={<Target size={15} />} kicker="Self-signal" accent="text-cyan" title="How familiar do these feel?">
                      <p className="mt-3 text-sm leading-6 text-slate-400">Rate your current confidence. You can change this later as your evidence improves.</p>
                    </StepHeader>
                    <div className="hidden rounded-2xl bg-cyan/10 p-3 text-cyan sm:block">
                      <Target />
                    </div>
                  </div>
                  <div className="mt-8 space-y-5">
                    {ONBOARDING_TOPICS.map((topic) => (
                      <RatingSlider key={topic} topic={topic} value={self_ratings[topic] ?? 0} onChange={setRating} />
                    ))}
                  </div>
                  <p className="mt-6 text-xs text-slate-500">{ratedCount} of {ONBOARDING_TOPICS.length} topics rated. Anything left at 0 is treated as unknown.</p>
                </Card>
              )}

              {step === 2 && (
                <Card className="p-8 sm:p-12">
                  <StepHeader icon={<Code2 size={15} />} kicker="Your tools" accent="text-violet" title="Which languages do you think in?">
                    <p className="mt-3 text-sm leading-6 text-slate-400">Pick one or more. AlgoForge stores starter templates and explanations in your preferred syntax.</p>
                  </StepHeader>
                  <div role="group" aria-label="Preferred languages" className="mt-8 grid gap-3 sm:grid-cols-2">
                    {LANGUAGES.map(({ value, label }) => {
                      const selected = preferred_languages.includes(value);
                      return (
                        <button key={value} type="button" role="checkbox" aria-checked={selected} onClick={() => toggleLanguage(value)} className={`flex items-center justify-between ${choiceClass(selected)}`}>
                          <span className="font-semibold">{label}</span>
                          <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${selected ? 'border-violet bg-violet text-white' : 'border-white/20 text-transparent'}`}>
                            <Check size={14} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {preferred_languages.length === 0 && <p className="mt-4 text-xs text-amber">Choose at least one language to continue.</p>}
                </Card>
              )}

              {step === 3 && (
                <Card className="p-8 sm:p-12">
                  <StepHeader icon={<Clock3 size={15} />} kicker="The contract" accent="text-mint" title="What are you optimizing for?" />
                  <div className="mt-7">
                    <RadioCards label="Goal" options={GOALS} value={goal} onChange={(v) => setField('goal', v)} accent="mint" columns="sm:grid-cols-2" />
                  </div>
                  <div className="mt-8 grid gap-5 sm:grid-cols-2">
                    <SliderField label="Timeline" unit="d" value={timeline_days} min={30} max={180} step={30} onChange={(v) => setField('timeline_days', v)} />
                    <SliderField label="Daily focus" unit="m" value={daily_minutes} min={15} max={180} step={15} onChange={(v) => setField('daily_minutes', v)} />
                  </div>
                  <div className="mt-8 rounded-2xl border border-white/[.08] bg-white/[.03] p-4 text-sm text-slate-300" aria-live="polite">
                    About <span className="font-semibold text-white">{totalHours} hours</span> of focused practice over {timeline_days} days
                    {selectedGoal ? <>, tuned for <span className="font-semibold text-white">{selectedGoal.label}</span></> : null}
                    {preferred_languages.length ? <> in {preferred_languages.map((l) => LANGUAGES.find((x) => x.value === l)?.label ?? l).join(', ')}</> : null}.
                  </div>
                </Card>
              )}
            </motion.div>
          </AnimatePresence>

          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-coral/25 bg-coral/10 p-3 text-sm text-coral">
              {error}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between">
            <Button variant="ghost" onClick={previous} disabled={step === 0 || loading}>
              <ArrowLeft size={16} />
              Back
            </Button>
            {isLast ? (
              <Button onClick={() => void finish()} loading={loading} disabled={!canContinue || loading}>
                Forge my sheet <Sparkles size={16} />
              </Button>
            ) : (
              <Button onClick={next} disabled={!canContinue}>
                Continue <ArrowRight size={16} />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
