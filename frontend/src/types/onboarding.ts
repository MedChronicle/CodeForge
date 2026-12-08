export const ONBOARDING_TOPICS = [
  'arrays',
  'strings',
  'recursion',
  'linked-list',
  'trees',
  'graphs',
  'dynamic-programming',
  'greedy',
] as const;

export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const LANGUAGES = ['python', 'javascript', 'typescript', 'java', 'cpp'] as const;
export const GOALS = ['interviews', 'competitive-programming', 'fundamentals'] as const;

export const LIMITS = {
  rating: { min: 1, max: 5 },
  timelineDays: { min: 7, max: 365 },
  dailyMinutes: { min: 15, max: 480 },
} as const;

export type OnboardingTopic = (typeof ONBOARDING_TOPICS)[number];
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];
export type Language = (typeof LANGUAGES)[number];
export type Goal = (typeof GOALS)[number];

export interface OnboardingDraft {
  experience_level: ExperienceLevel;
  self_ratings: Partial<Record<OnboardingTopic, number>>;
  preferred_languages: Language[];
  goal: Goal;
  timeline_days: number;
  daily_minutes: number;
}

// A function, so each form gets its own fresh object and arrays
export const createOnboardingDraft = (): OnboardingDraft => ({
  experience_level: 'beginner',
  self_ratings: {},
  preferred_languages: [],
  goal: 'interviews',
  timeline_days: 90,
  daily_minutes: 60,
});

export type OnboardingErrors = Partial<Record<keyof OnboardingDraft, string>>;

const inRange = (value: number, { min, max }: { min: number; max: number }) =>
  Number.isInteger(value) && value >= min && value <= max;

export function validateOnboarding(draft: OnboardingDraft): OnboardingErrors {
  const errors: OnboardingErrors = {};

  if (draft.preferred_languages.length === 0) {
    errors.preferred_languages = 'Choose at least one language.';
  }
  if (!Object.values(draft.self_ratings).every((r) => inRange(r, LIMITS.rating))) {
    errors.self_ratings = `Ratings must be ${LIMITS.rating.min} to ${LIMITS.rating.max}.`;
  }
  if (!inRange(draft.timeline_days, LIMITS.timelineDays)) {
    errors.timeline_days = `Choose ${LIMITS.timelineDays.min} to ${LIMITS.timelineDays.max} days.`;
  }
  if (!inRange(draft.daily_minutes, LIMITS.dailyMinutes)) {
    errors.daily_minutes = `Choose ${LIMITS.dailyMinutes.min} to ${LIMITS.dailyMinutes.max} minutes.`;
  }

  return errors;
}
