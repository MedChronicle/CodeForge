import { render, type RenderOptions } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

interface RouterRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  /** URL the test starts on */
  route?: string;
  /** Route pattern, needed when the component uses useParams */
  path?: string;
}

export function renderWithRouter(
  element: ReactElement,
  { route = '/', path, ...options }: RouterRenderOptions = {},
) {
  let currentPath = route;

  // Records the URL so tests can check where navigation went
  function LocationSpy() {
    const { pathname, search, hash } = useLocation();
    currentPath = `${pathname}${search}${hash}`;
    return null;
  }

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[route]}>
        {path ? (
          <Routes>
            <Route path={path} element={children} />
            <Route path="*" element={null} />
          </Routes>
        ) : (
          children
        )}
        <LocationSpy />
      </MemoryRouter>
    );
  }

  return {
    user: userEvent.setup(),
    getCurrentPath: () => currentPath,
    ...render(element, { wrapper: Wrapper, ...options }),
  };
}
