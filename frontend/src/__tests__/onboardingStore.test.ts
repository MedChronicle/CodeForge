import { act } from '@testing-library/react';
import { useOnboardingStore } from '../store/onboardingStore';
import { ONBOARDING_TOPICS } from '../types/onboarding';

type Store = ReturnType<typeof useOnboardingStore.getState>;
type Language = Parameters<Store['toggleLanguage']>[0];

const state = () => useOnboardingStore.getState();

const toggle = (...languages: Language[]) =>
  languages.forEach((language) => act(() => state().toggleLanguage(language)));

describe('onboarding store', () => {
  beforeEach(() => act(() => state().reset()));

  describe('language selection', () => {
    it.each<[string, Language[], Language[]]>([
      ['selects the first language', ['python'], ['python']],
      ['appends in selection order', ['python', 'java'], ['python', 'java']],
      ['deselects when another remains', ['python', 'java', 'python'], ['java']],
      ['refuses to remove the last language', ['python', 'java', 'python', 'java'], ['java']],
      ['re-adds a removed language at the end', ['python', 'java', 'python', 'python'], ['java', 'python']],
    ])('%s', (_name, clicks, expected) => {
      toggle(...clicks);
      expect(state().preferred_languages).toEqual(expected);
    });

    it('never becomes empty or holds duplicates during repeated toggling', () => {
      const clicks: Language[] = ['python', 'python', 'java', 'java', 'java', 'python', 'python'];

      clicks.forEach((language) => {
        toggle(language);
        const selected = state().preferred_languages;
        expect(selected.length).toBeGreaterThan(0);
        expect(new Set(selected).size).toBe(selected.length);
      });
    });

    it('does not mutate the previous array', () => {
      toggle('python');
      const before = state().preferred_languages;
      const copy = [...before];

      toggle('java');

      expect(before).toEqual(copy);
      expect(state().preferred_languages).not.toBe(before);
    });
  });

  describe('self ratings', () => {
    it('has exactly one rating per assessment topic', () => {
      expect(Object.keys(state().self_ratings).sort()).toEqual([...ONBOARDING_TOPICS].sort());
    });

    it.each([...ONBOARDING_TOPICS])('starts %s at zero so a cold start is submittable', (topic) => {
      expect(state().self_ratings[topic]).toBe(0);
    });
  });

  describe('reset', () => {
    it('restores the initial languages and ratings', () => {
      const { preferred_languages, self_ratings } = state();
      const initial = structuredClone({ preferred_languages, self_ratings });

      toggle('python', 'java');
      act(() => state().reset());

      expect(state().preferred_languages).toEqual(initial.preferred_languages);
      expect(state().self_ratings).toEqual(initial.self_ratings);
    });
  });
});
