import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Start every test from a clean slate.
afterEach(() => {
  cleanup(); // unmount rendered components
  vi.restoreAllMocks(); // undo vi.spyOn
  vi.useRealTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

// Browser APIs that jsdom does not implement. Plain functions, so mock resets cannot wipe them.
if (!window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

class ObserverStub {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds: number[] = [];
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

globalThis.ResizeObserver ??= ObserverStub as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= ObserverStub as unknown as typeof IntersectionObserver;

window.scrollTo = () => {};
Element.prototype.scrollIntoView ??= () => {};
