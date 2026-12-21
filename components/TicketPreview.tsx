"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { TicketScanner } from "@/components/TicketScanner";

// Renders a confirmed ticket for the fan to show at the venue door. When the
// artist uploaded a ticket design it's used as the background; otherwise a
// minimal generated ticket is shown. In both cases the ticket code + QR code
// are prominent so door staff can scan or key them in.
export function TicketPreview({
  ticketCode,
  ticketQrDataUrl,
  showTitle,
  artistName,
  showStartAt,
  showVenue,
  showCity,
  ticketDesignPath,
}: {
  ticketCode: string;
  ticketQrDataUrl?: string | null;
  showTitle: string;
  artistName: string;
  showStartAt: string | null;
  showVenue: string | null;
  showCity: string | null;
  ticketDesignPath: string | null;
}) {
  const [scanning, setScanning] = useState(false);
  // Fetch the QR code client-side when it wasn't passed in (e.g. from the
  // order-confirmation screen; the email generates it server-side).
  const [qr, setQr] = useState<string | null>(ticketQrDataUrl ?? null);

  useEffect(() => {
    if (qr || !ticketCode) return;
    fetch(`/api/ticket-qr?code=${encodeURIComponent(ticketCode)}`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        const base64 = Buffer.from(buf).toString("base64");
        setQr(`data:image/png;base64,${base64}`);
      })
      .catch(() => {});
  }, [ticketCode, qr]);

  return (
    <div className="max-w-sm mx-auto rounded-2xl border border-line-strong bg-surface p-6 shadow-lg">
      {/* Artist design as ticket background */}
      {ticketDesignPath && (
        <div className="relative rounded-xl overflow-hidden border border-line mb-4 aspect-[3/2]">
          <Image
            src={ticketDesignPath}
            alt={`${showTitle} ticket design`}
            fill
            className="object-cover"
            sizes="320px"
          />
          <div className="absolute inset-0 bg-black/20 flex items-end p-4">
            <div className="text-white">
              <div className="text-xs font-bold uppercase tracking-widest text-white/80">
                PREEM
              </div>
              <div className="text-2xl font-bold">{showTitle}</div>
            </div>
          </div>
        </div>
      )}

      <div className="mb-4">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
            Entry pass
          </span>
          <span className="text-xs font-bold text-paper">{ticketCode}</span>
        </div>
        <div className="flex justify-center items-center gap-4 py-4 bg-surface-2 rounded-lg border border-line">
          {ticketQrDataUrl && (
            <img
              src={ticketQrDataUrl}
              alt="QR code"
              className="h-24 w-24"
              decoding="async"
            />
          )}
          <div className="text-[11px] font-mono font-bold text-accent">
            {ticketCode}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs text-muted">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wide">When</div>
          <div className="font-medium">{showStartAt ?? "TBA"}</div>
        </div>
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wide">Where</div>
          <div className="font-medium">
            {[showVenue, showCity].filter(Boolean).join(" · ") || "TBA"}
          </div>
        </div>
      </div>

      {artistName && (
        <p className="mt-3 text-[11px] text-muted">
          {artistName} — show this code at the venue for entry
        </p>
      )}

      <div className="mt-6 flex gap-2">
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="flex-1 rounded-lg border border-line px-3 py-2 text-xs font-medium transition-colors hover:bg-surface-2"
        >
          Scan another ticket
        </button>
      </div>

      {scanning && <TicketScanner onScan={() => setScanning(false)} />}
    </div>
  );
}
