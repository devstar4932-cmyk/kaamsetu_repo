import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('KaamSetu ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-lowest border border-outline-variant rounded-[20px] p-6 flex flex-col gap-3">
            <h1 className="font-headline text-xl font-semibold text-on-surface">
              Something went wrong
            </h1>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Your session stayed safe. Reload to continue preparing your scheme checklist.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer w-fit"
            >
              Reload KaamSetu
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
