"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Loader";
import { TicketScanner } from "@/components/TicketScanner";

export default function ScanPage() {
  const router = useRouter();
  const [ticketCode, setTicketCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<{
    valid: boolean;
    reason?: string;
    ticket?: {
      code: string;
      fanName: string;
      showTitle: string;
      venue: string | null;
      city: string | null;
      showStartAt: string | null;
      artistName: string;
      amountKobo: number;
      purchasedAt: string | null;
    };
  } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verifyCode(code: string) {
    setVerifying(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/shows/ticket/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketCode: code }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Could not verify ticket.");
      } else {
        setResult(body);
      }
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleManualVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketCode.trim()) return;
    await verifyCode(ticketCode.trim());
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-8 sm:px-8">
      <h1 className="mb-6 text-xl font-bold">Ticket Scanner</h1>
      <p className="mb-4 text-sm text-muted">
        Scan a fan&apos;s ticket QR code or enter the code manually to verify entry.
      </p>

      <div className="space-y-4">
        <div className="rounded-xl border border-line p-4 bg-surface">
          <h2 className="mb-3 text-sm font-bold">Scan with camera</h2>
          {scanning ? (
            <TicketScanner
              onScan={() => {
                setScanning(false);
              }}
            />
          ) : (
            <Button variant="outline" onClick={() => setScanning(true)}>
              Open camera
            </Button>
          )}
        </div>

        <div className="rounded-xl border border-line p-4 bg-surface">
          <h2 className="mb-3 text-sm font-bold">Or enter code manually</h2>
          <form onSubmit={handleManualVerify} className="flex gap-2">
            <input
              type="text"
              value={ticketCode}
              onChange={(e) => setTicketCode(e.target.value)}
              placeholder="PREEM-XXXXXXXX"
              className="flex-1 rounded-lg border border-input-border bg-surface px-3.5 py-2.5 text-sm text-paper focus:border-accent"
            />
            <Button type="submit" variant="primary" disabled={verifying || !ticketCode.trim()}>
              {verifying ? <Spinner size="xs" tone="current" /> : "Verify"}
            </Button>
          </form>
        </div>

        {error && (
          <div className="rounded-xl border border-[#ff4d6d] bg-[#ff4d6d]/10 p-4 text-[#ff4d6d] text-sm">
            {error}
          </div>
        )}

        {result && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              result.valid
                ? "border-[#34d399] bg-[#34d399]/10"
                : "border-[#ff4d6d] bg-[#ff4d6d]/10"
            }`}
          >
            {result.valid ? (
              <>
                <div className="font-bold text-[#34d399] mb-2">✅ Valid ticket</div>
                <div className="space-y-1 text-muted">
                  <div>
                    <span className="font-bold">Code:</span> {result.ticket?.code}
                  </div>
                  <div>
                    <span className="font-bold">Fan:</span> {result.ticket?.fanName}
                  </div>
                  <div>
                    <span className="font-bold">Show:</span> {result.ticket?.showTitle}
                  </div>
                  <div>
                    <span className="font-bold">Venue:</span>{" "}
                    {[result.ticket?.venue, result.ticket?.city].filter(Boolean).join(" · ") || "TBA"}
                  </div>
                  <div>
                    <span className="font-bold">Paid:</span>{" "}
                    {result.ticket?.amountKobo ? `₦${(result.ticket.amountKobo / 100).toLocaleString()}` : "—"}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="font-bold text-[#ff4d6d] mb-1">❌ Not valid</div>
                <p className="text-muted">{result.reason}</p>
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-6">
        <button
          type="button"
          onClick={() => router.back()}
          className="text-sm text-muted hover:text-paper"
        >
          ← Back
        </button>
      </div>
    </main>
  );
}
