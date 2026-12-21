import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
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
