"use client";

import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";

// Shared recovery UI for failed/delayed payment verification. Surfaces the
// payment reference, a "Check status" retry, support copy, and a link to the
// fan library so a buyer can recover without losing their payment.
export function PaymentRecovery({
  error,
  reference,
  checking,
  onCheckStatus,
  onClose,
}: {
  error: string | null;
  reference: string;
  checking: boolean;
  onCheckStatus: () => void;
  onClose: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-sm text-center">
      <h3 className="mb-2 text-lg font-bold">Payment not confirmed yet</h3>
      <p className="mb-4 text-sm text-muted">
        {error ??
          "We received your payment but couldn't confirm it yet. You won't be charged twice."}
      </p>
      {reference && (
        <p className="mb-4 font-mono text-xs text-muted">
          Reference: {reference}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Button variant="primary" className="w-full" onClick={onCheckStatus} disabled={checking}>
          {checking ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size="xs" tone="current" /> Checking…
            </span>
          ) : (
            "Check status"
          )}
        </Button>
        <a
          href="/fans"
          className="text-sm text-muted underline hover:text-paper"
        >
          Open My Music Collections
        </a>
        <Button variant="outline" className="w-full" onClick={onClose}>
          Close
        </Button>
      </div>
      <p className="mt-4 text-xs text-muted">
        Still stuck? Contact Preem support with the reference above.
      </p>
    </div>
  );
}
