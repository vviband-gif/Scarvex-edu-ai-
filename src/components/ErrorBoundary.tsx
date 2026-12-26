import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** 'fullscreen' for app root, 'panel' for isolated workspace views */
  variant?: 'fullscreen' | 'panel';
  /** Changing this key resets a caught panel error (e.g. active route/tab) */
  resetKey?: string | number;
  /** Optional custom title for panel fallback */
  title?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(error: Error) {
    console.error('SCARVEX EDU AI ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          displayMsg = `Cloud sync notice (${parsed.operationType} on ${parsed.path}): ${parsed.error}`;
        }
      } catch {
        // plain string message
      }

      if (this.props.variant === 'panel') {
        return (
          <div
            role="alert"
            className="my-6 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4 text-[var(--text)]"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">
                  Panel Recovery
                </p>
                <h2 className="font-display text-base font-semibold text-[var(--text)]">
                  {this.props.title || 'This module ran into an error'}
                </h2>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed break-words">
                  {displayMsg}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent-accessible-bg,var(--accent))] text-[var(--accent-fg)] hover:opacity-90 transition-all active:scale-[0.98]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Module
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--border-strong)] transition-all active:scale-[0.98]"
              >
                Reload App
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-dvh bg-[#000000] text-[#FFFFFF] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#181818] border border-[#292929] rounded-2xl p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="w-11 h-11 rounded-xl bg-[#111111] border border-[#292929] flex items-center justify-center text-[#FFFFFF]">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <p className="font-mono text-[11px] text-[#71717A]">SCARVEX EDU AI</p>
              <h1 className="font-display text-xl font-semibold text-[#FFFFFF]">
                Workspace Interrupted
              </h1>
              <p className="text-sm text-[#A1A1AA] leading-relaxed break-words">
                {displayMsg}
              </p>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap pt-1">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.reload();
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] transition-all active:scale-[0.98]"
              >
                <RefreshCw className="w-4 h-4" />
                Reload Workspace
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.setItem('scarvex_last_section_v1', 'dashboard');
                  } catch {
                    // ignore storage errors
                  }
                  this.setState({ hasError: false, message: '' });
                  window.location.reload();
                }}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs font-medium rounded-xl bg-[#111111] text-[#FFFFFF] border border-[#292929] hover:border-[#52525B] transition-all active:scale-[0.98]"
              >
                <Home className="w-4 h-4" />
                Return to Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
