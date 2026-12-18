import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is captured by the boundary to keep the workspace recoverable.
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="error-fallback" role="alert">
        <h1>Something went wrong</h1>
        <p>CutCue Studio ran into an unexpected error. Your saved reviews on this device are unaffected.</p>
        <button className="button primary" type="button" onClick={() => window.location.reload()}>
          Reload CutCue Studio
        </button>
      </main>
    );
  }
}
