'use client';

import { useEffect, useState } from 'react';
import { useWalletExtensionDetection } from '@/lib/wallet/detection';

interface NoWalletGuidanceProps {
  onClose?: () => void;
  onProceed?: () => void;
}

export default function NoWalletGuidance({
  onClose,
  onProceed,
}: NoWalletGuidanceProps) {
  const detection = useWalletExtensionDetection();
  const [isRechecking, setIsRechecking] = useState(false);

  const hasProbeFailure =
    typeof detection === 'object' &&
    detection !== null &&
    'probeFailed' in detection &&
    Boolean((detection as { probeFailed?: boolean }).probeFailed);

  const probeFailureReason =
    typeof detection === 'object' &&
    detection !== null &&
    'probeError' in detection
      ? (detection as { probeError?: string | Error | null }).probeError
      : null;

  const failureReasonText =
    probeFailureReason instanceof Error
      ? probeFailureReason.message
      : typeof probeFailureReason === 'string' && probeFailureReason.length > 0
        ? probeFailureReason
        : null;

  useEffect(() => {
    if (!isRechecking) return;
    const timer = setTimeout(() => setIsRechecking(false), 500);
    return () => clearTimeout(timer);
  }, [isRechecking]);

  const handleRecheck = () => {
    setIsRechecking(true);
    if (
      typeof detection === 'object' &&
      detection !== null &&
      'recheck' in detection &&
      typeof (detection as { recheck?: () => void }).recheck === 'function'
    ) {
      (detection as { recheck: () => void }).recheck();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  if (hasProbeFailure) {
    return (
      <div
        className="rounded-lg border border-amber-300 bg-amber-50 p-6"
        role="alert"
        data-testid="wallet-detection-failed"
      >
        <h2 className="text-lg font-semibold text-amber-900">
          Wallet detection failed
        </h2>
        <p className="mt-2 text-sm text-amber-800">
          We couldn&apos;t check for installed Stellar wallets. This usually
          means a browser extension is broken, blocked, or missing permissions.
        </p>
        {failureReasonText && (
          <p className="mt-2 text-sm text-amber-700" data-testid="wallet-probe-error">
            Reason: {failureReasonText}
          </p>
        )}
        <p className="mt-2 text-sm text-amber-800">
          Try reloading the page, or check your browser extension permissions
          and try again.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleRecheck}
            disabled={isRechecking}
            className="rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {isRechecking ? 'Rechecking…' : 'Recheck'}
          </button>
          {onProceed && (
            <button
              type="button"
              onClick={onProceed}
              className="rounded-md border border-amber-400 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              Proceed anyway
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              Close
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-lg border border-slate-200 bg-white p-6"
      data-testid="no-wallet-guidance"
    >
      <h2 className="text-lg font-semibold text-slate-900">
        NO STELLAR WALLET DETECTED
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        To continue, install a Stellar wallet extension such as Freighter,
        xBull, or Albedo, then refresh this page.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={handleRecheck}
          disabled={isRechecking}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {isRechecking ? 'Rechecking…' : 'Recheck'}
        </button>
        {onProceed && (
          <button
            type="button"
            onClick={onProceed}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            Proceed anyway
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}