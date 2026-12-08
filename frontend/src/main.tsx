import { Component, StrictMode, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/globals.css';

// Shows a recovery screen instead of a blank page if rendering crashes
class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Send this to an error tracking service if you use one
    console.error('App crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div role="alert" className="grid min-h-screen place-items-center bg-ink p-6 text-center text-white">
        <div>
          <h1 className="font-display text-2xl">Something went wrong</h1>
          <button
            type="button"
            className="mt-4 rounded-lg bg-violet px-4 py-2 font-medium"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root was not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <Suspense
        fallback={
          <div role="status" className="grid min-h-screen place-items-center bg-ink text-white">
            Loading AlgoForge…
          </div>
        }
      >
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
);
