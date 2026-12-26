import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Sanatan Katha by RK UI error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-dvh flex items-center justify-center p-6"
          style={{ backgroundColor: '#170d08', color: '#f5ecde' }}
        >
          <div
            className="max-w-md w-full rounded-2xl border p-6 text-center space-y-4"
            style={{ backgroundColor: '#22140c', borderColor: '#4a2e1d' }}
          >
            <h1 className="text-xl font-semibold" style={{ color: '#f2d28b' }}>
              Sanatan Katha by RK
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: '#e6d6bf' }}>
              The interface ran into an error while loading: {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[44px] px-5 rounded-xl font-semibold text-sm cursor-pointer"
              style={{ backgroundColor: '#d9822b', color: '#1a0d07' }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

if (import.meta.env.PROD) {
  // Register service worker in production builds for full Android PWA installability & offline shell caching
  registerSW({
    immediate: true,
  });
} else if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  // Clean up any stale dev service workers and caches so restarts never serve blank/mismatched modules
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        registration.unregister().catch(() => {});
      });
    })
    .catch(() => {});

  if ('caches' in window) {
    caches
      .keys()
      .then((keys) => {
        keys.forEach((key) => {
          caches.delete(key).catch(() => {});
        });
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
