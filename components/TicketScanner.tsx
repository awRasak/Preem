"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";

// Scans a QR code from the camera and calls onScan with the decoded ticket
// code. Falls back gracefully when the camera isn't available or the
// library can't initialize — the fan can always key in the code manually.
export function TicketScanner({ onScan }: { onScan: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [elementId] = useState(() => `reader-${Date.now()}`);
  const qrInstanceRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {

    const container = document.createElement("div");
    container.id = elementId;
    document.body.appendChild(container);

    const qrCode = new Html5Qrcode(elementId);
    qrInstanceRef.current = qrCode;

    qrCode
      .start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
        },
        (decodedText: string) => {
          // Only treat it as a ticket code if it looks like one.
          if (/^PREEM-[A-Z0-9]{6,}$/i.test(decodedText)) {
            qrCode.stop().then(() => {
              try { qrCode.clear(); } catch { /* ignore */ }
              setScanning(false);
              onScan();
            });
          }
        },
        () => {
          // Ignore per-frame scan errors; they're expected while hunting.
        }
      )
      .then(() => setScanning(true))
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? `Camera not available — key in the code manually: ${err.message}`
            : "Camera not available — key in the code manually.",
        );
        setScanning(false);
      });

    return () => {
      try { qrCode.stop(); } catch { /* ignore */ }
      try { qrCode.clear(); } catch { /* ignore */ }
      document.body.removeChild(container);
    };
  }, [onScan, elementId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
      <div className="relative max-w-md w-full bg-surface rounded-2xl p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => {
            try { qrInstanceRef.current?.stop(); } catch { /* ignore */ }
            try { qrInstanceRef.current?.clear(); } catch { /* ignore */ }
            onScan();
          }}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:text-paper"
        >
          ✕
        </button>
        <h3 className="mb-2 text-lg font-bold">Scan ticket QR code</h3>
        <p className="mb-4 text-sm text-muted">
          Point the camera at the ticket&apos;s QR code to verify it.
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-lg border border-[#ff4d6d] bg-[#ff4d6d]/10 text-[#ff4d6d] text-sm">
            {error}
          </div>
        )}

        {scanning && (
          <div className="flex items-center justify-center mb-4" id={elementId} />
        )}

        {!scanning && !error && (
          <div className="text-center text-sm text-muted">
            Camera is initializing…
          </div>
        )}

        <p className="mt-4 text-[11px] text-muted">
          Can&apos;t scan? Key in the 8-character code after &quot;PREEM-&quot; instead.
        </p>
      </div>
    </div>
  );
}
