import React from 'react';
import { AlertTriangle } from 'lucide-react';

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

  override render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while rendering CipherBox. Your locally encrypted vault remains safe.';
      if (this.state.message.includes('permission-denied') || this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'Cloud sync permission was denied. Verify you are signed in with the Google account that owns this vault.';
      }
      return (
        <div className="min-h-[100dvh] bg-white dark:bg-[#090B0E] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-slate-50 dark:bg-[#11151B] border border-rose-200 dark:border-rose-500/30 p-6 space-y-4 text-center">
            <AlertTriangle className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto" />
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              CipherBox encountered an error
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#04120C] text-sm font-semibold hover:bg-emerald-700 dark:hover:bg-emerald-400 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
