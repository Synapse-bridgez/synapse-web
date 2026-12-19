'use client';

import React from 'react';
import { reportError } from '@/lib/telemetry';
import { getActiveTab } from '@/lib/tabs';

interface TabErrorBoundaryProps {
  /** Name of the tab, used as telemetry context. */
  tabName?: string;
  /** Whether a wallet is currently connected. */
  walletConnected?: boolean;
  /** Public wallet address (logged as-is; not a secret). */
  walletAddress?: string;
  /** Contract ID involved in the failing operation. */
  contractId?: string;
  children: React.ReactNode;
}

interface TabErrorBoundaryState {
  hasError: boolean;
}

interface FallbackBoundaryState {
  hasError: boolean;
}

/**
 * Nested boundary that guards the fallback UI itself. If the fallback throws
 * (e.g. a missing translation key), we degrade to a plain-text message with a
 * retry button instead of leaving the tab blank.
 */
class FallbackBoundary extends React.Component<
  { onRetry: () => void; children: React.ReactNode },
  FallbackBoundaryState
> {
  state: FallbackBoundaryState = { hasError: false };

  static getDerivedStateFromError(): FallbackBoundaryState {
    return { hasError: true };
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Something went wrong while displaying this error.
          </p>
          <button
            type="button"
            className="rounded-md border px-3 py-1.5 text-sm"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry();
            }}
          >
            Try again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Contains crashes inside a tab and reports them to telemetry with enough
 * context (tab name, wallet-connected state, contract ID) to debug production
 * issues. Sensitive data is scrubbed by the telemetry client before reporting.
 */
export class TabErrorBoundary extends React.Component<
  TabErrorBoundaryProps,
  TabErrorBoundaryState
> {
  state: TabErrorBoundaryState = { hasError: false };

  /** Prevents duplicate reports when React re-invokes the boundary. */
  private hasReported = false;

  static getDerivedStateFromError(): TabErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    if (this.hasReported) {
      return;
    }
    this.hasReported = true;

    const tabName = this.props.tabName ?? getActiveTab();

    reportError(error, {
      event: 'tab_render_error',
      tabName,
      walletConnected: this.props.walletConnected,
      walletAddress: this.props.walletAddress,
      contractId: this.props.contractId,
      componentStack: errorInfo.componentStack,
    });
  }

  private handleRetry = (): void => {
    this.hasReported = false;
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <FallbackBoundary onRetry={this.handleRetry}>
          <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
            <h2 className="text-lg font-semibold">Something went wrong</h2>
            <p className="text-sm text-muted-foreground">
              This tab encountered an unexpected error. The issue has been
              reported.
            </p>
            <button
              type="button"
              className="rounded-md border px-3 py-1.5 text-sm"
              onClick={this.handleRetry}
            >
              Try again
            </button>
          </div>
        </FallbackBoundary>
      );
    }

    return this.props.children;
  }
}

export default TabErrorBoundary;
