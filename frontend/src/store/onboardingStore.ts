import { create } from 'zustand';
import { devtools, persist, createJSONStorage } from 'zustand/middleware';
import { ONBOARDING_TOPICS, type OnboardingDraft } from '../types/onboarding';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const LAST_STEP = 3;
export const MAX_RATING = 5;
export const TIMELINE_RANGE = { min: 7, max: 365 } as const;
export const DAILY_MINUTES_RANGE = { min: 15, max: 480 } as const;

const STORAGE_KEY = 'algoforge.onboarding';
const STORAGE_VERSION = 1;

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type FieldErrors = Partial<Record<keyof OnboardingDraft, string>>;

interface OnboardingState extends OnboardingDraft {
  step: number;
  /** Highest step the user has reached; lets the stepper allow jumping back and forth safely. */
  maxStepReached: number;
  /** Direction of the last navigation, useful for slide animations. */
  direction: 1 | -1;
  errors: FieldErrors;

  setField: <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => void;
  setFields: (patch: Partial<OnboardingDraft>) => void;
  setRating: (topic: string, value: number) => void;
  toggleLanguage: (language: string) => void;
  goTo: (step: number) => void;
  next: () => boolean;
  previous: () => void;
  validateStep: (step?: number) => boolean;
  reset: () => void;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

const createInitialDraft = (): OnboardingDraft => ({
  experience_level: 'beginner',
  self_ratings: Object.fromEntries(ONBOARDING_TOPICS.map((topic) => [topic, 0])),
  preferred_languages: ['python'],
  goal: 'placements',
  timeline_days: 90,
  daily_minutes: 60,
});

/** Pure validation per step, so it can be reused in components and tests. */
export function validateDraft(draft: OnboardingDraft, step: number): FieldErrors {
  const errors: FieldErrors = {};

  switch (step) {
    case 0:
      if (!draft.experience_level) errors.experience_level = 'Choose your experience level.';
      break;
    case 1:
      if (Object.values(draft.self_ratings).every((rating) => rating === 0)) {
        errors.self_ratings = 'Rate at least one topic so we can personalise your path.';
      }
      break;
    case 2:
      if (draft.preferred_languages.length === 0) {
        errors.preferred_languages = 'Pick at least one language.';
      }
      if (!draft.goal) errors.goal = 'Choose a goal.';
      break;
    case 3:
      if (draft.timeline_days < TIMELINE_RANGE.min || draft.timeline_days > TIMELINE_RANGE.max) {
        errors.timeline_days = `Timeline must be ${TIMELINE_RANGE.min}–${TIMELINE_RANGE.max} days.`;
      }
      if (draft.daily_minutes < DAILY_MINUTES_RANGE.min || draft.daily_minutes > DAILY_MINUTES_RANGE.max) {
        errors.daily_minutes = `Daily time must be ${DAILY_MINUTES_RANGE.min}–${DAILY_MINUTES_RANGE.max} minutes.`;
      }
      break;
  }

  return errors;
}

/** Keeps only the draft fields (no actions, no UI state). */
const pickDraft = (state: OnboardingDraft): OnboardingDraft => ({
  experience_level: state.experience_level,
  self_ratings: state.self_ratings,
  preferred_languages: state.preferred_languages,
  goal: state.goal,
  timeline_days: state.timeline_days,
  daily_minutes: state.daily_minutes,
});

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

export const useOnboardingStore = create<OnboardingState>()(
  devtools(
    persist(
      (set, get) => ({
        ...createInitialDraft(),
        step: 0,
        maxStepReached: 0,
        direction: 1,
        errors: {},

        setField: (key, value) =>
          set(
            (state) => {
              // Clear the error for the field being edited.
              const { [key]: _removed, ...errors } = state.errors;
              return { [key]: value, errors } as Partial<OnboardingState>;
            },
            false,
            `onboarding/setField:${String(key)}`,
          ),

        setFields: (patch) => set({ ...patch }, false, 'onboarding/setFields'),

        setRating: (topic, value) =>
          set(
            (state) => {
              const { self_ratings: _removed, ...errors } = state.errors;
              return {
                self_ratings: { ...state.self_ratings, [topic]: clamp(Math.round(value), 0, MAX_RATING) },
                errors,
              };
            },
            false,
            'onboarding/setRating',
          ),

        toggleLanguage: (language) =>
          set(
            (state) => {
              const selected = state.preferred_languages;
              const isSelected = selected.includes(language);

              // Always keep at least one language selected.
              if (isSelected && selected.length === 1) return state;

              const { preferred_languages: _removed, ...errors } = state.errors;
              return {
                preferred_languages: isSelected
                  ? selected.filter((item) => item !== language)
                  : [...selected, language],
                errors,
              };
            },
            false,
            'onboarding/toggleLanguage',
          ),

        validateStep: (step) => {
          const state = get();
          const errors = validateDraft(pickDraft(state), step ?? state.step);
          set({ errors }, false, 'onboarding/validateStep');
          return Object.keys(errors).length === 0;
        },

        /** Returns false (and sets errors) if the current step is invalid. */
        next: () => {
          if (!get().validateStep()) return false;
          set(
            (state) => {
              const step = Math.min(LAST_STEP, state.step + 1);
              return { step, direction: 1, maxStepReached: Math.max(state.maxStepReached, step), errors: {} };
            },
            false,
            'onboarding/next',
          );
          return true;
        },

        previous: () =>
          set(
            (state) => ({ step: Math.max(0, state.step - 1), direction: -1, errors: {} }),
            false,
            'onboarding/previous',
          ),

        goTo: (target) =>
          set(
            (state) => {
              const step = clamp(target, 0, Math.min(LAST_STEP, state.maxStepReached));
              return { step, direction: step >= state.step ? 1 : -1, errors: {} };
            },
            false,
            'onboarding/goTo',
          ),

        reset: () => {
          useOnboardingStore.persist.clearStorage();
          set(
            { ...createInitialDraft(), step: 0, maxStepReached: 0, direction: 1, errors: {} },
            false,
            'onboarding/reset',
          );
        },
      }),
      {
        name: STORAGE_KEY,
        version: STORAGE_VERSION,
        storage: createJSONStorage(() => localStorage),

        // Persist progress only, not errors or animation direction.
        partialize: (state) => ({
          ...pickDraft(state),
          step: state.step,
          maxStepReached: state.maxStepReached,
        }),

        // Add new topics to old saved drafts and drop topics that no longer exist.
        merge: (persisted, current) => {
          const saved = (persisted ?? {}) as Partial<OnboardingState>;
          const baseRatings = createInitialDraft().self_ratings;
          const savedRatings = saved.self_ratings ?? {};

          return {
            ...current,
            ...saved,
            self_ratings: Object.fromEntries(
              Object.keys(baseRatings).map((topic) => [topic, savedRatings[topic] ?? 0]),
            ),
            step: clamp(saved.step ?? 0, 0, LAST_STEP),
            maxStepReached: clamp(saved.maxStepReached ?? 0, 0, LAST_STEP),
          };
        },

        // Bump STORAGE_VERSION and handle old shapes here.
        migrate: (persisted) => persisted as OnboardingState,
      },
    ),
    { name: 'onboarding-store', enabled: import.meta.env.DEV },
  ),
);

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

export const selectStep = (s: OnboardingState) => s.step;
export const selectErrors = (s: OnboardingState) => s.errors;
export const selectIsFirstStep = (s: OnboardingState) => s.step === 0;
export const selectIsLastStep = (s: OnboardingState) => s.step === LAST_STEP;
export const selectProgress = (s: OnboardingState) => (s.step / LAST_STEP) * 100;
export const selectRatedCount = (s: OnboardingState) =>
  Object.values(s.self_ratings).filter((rating) => rating > 0).length;

/** Returns just the payload to send to your API. */
export const selectDraft = (s: OnboardingState): OnboardingDraft => pickDraft(s);
