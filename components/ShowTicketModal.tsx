"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loadScript } from "@/lib/load-script";
import { openSquadCheckout } from "@/lib/squad-widget";
import {
  dismissNewestMonipayPopup,
  isMonipayPopupOpen,
  monipayPopupErrorMessage,
} from "@/lib/monipay";
import { Button } from "@/components/Button";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { PaymentRecovery } from "@/components/PaymentRecovery";
import { Spinner } from "@/components/Loader";
import { Field, Input } from "@/components/Field";
import { useBuyerDetails } from "@/components/useBuyerDetails";
import { formatNaira, formatShowDate } from "@/lib/format";
import { MIN_CHECKOUT_KOBO } from "@/lib/minimum-price";

declare global {
  interface Window {
    PaystackPop: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency?: string;
        ref: string;
        onClose?: () => void;
        callback?: (transaction: { reference: string }) => void;
      }) => { openIframe: () => void };
    };
    Monipay: new () => {
      checkout: (options: {
        key: string;
        email: string;
        amount: number;
        // Our reference travels via `metadata` and the popup creates the
        // order under it -- the server must NOT pre-register the same
        // reference. See /api/checkout/verify-monipay.
        metadata?: Record<string, string>;
        onLoad?: () => void;
        onSuccess?: (data: unknown) => void;
        onCancel?: () => void;
        onError?: (error: unknown) => void;
      }) => void;
    };
  }
}

type Step = "closed" | "form" | "submitting" | "verifying" | "done" | "error";

export function BuyTicketButton({
  show,
  artistName,
  tiers,
}: {
  show: {
    id: string;
    title: string;
    venue: string | null;
    city: string | null;
    start_at: string;
    sales_close_at?: string | null;
    ticket_price_kobo: number;
  };
  artistName: string;
  tiers?: { id: string; name: string; price_kobo: number; quantity: number; design: string; design_image_path?: string | null; soldCount?: number }[];
}) {
  const [step, setStep] = useState<Step>("closed");
  const {
    fanName,
    fanPhone,
    fanEmail,
    emailLocked,
    setFanName,
    setFanPhone,
    setFanEmail,
    prefill: prefillBuyerDetails,
  } = useBuyerDetails();
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [checking, setChecking] = useState(false);
  const [ticketCode, setTicketCode] = useState<string | null>(null);
  const dialogRef = useDialogA11y({ open: step !== "closed", onClose: () => setStep("closed") });
  const router = useRouter();
  // Synchronous double-submit guard -- see BuyButton's payingRef for why
  // state alone can't close the double-tap race. Released on every path
  // back to the form.
  const payingRef = useRef(false);

  const hasTiers = !!tiers && tiers.length > 0;
  const [selectedTierId, setSelectedTierId] = useState<string | null>(
    hasTiers ? (tiers![0]?.id ?? null) : null,
  );
  const selectedTier = hasTiers ? tiers!.find((t) => t.id === selectedTierId) : null;
  const amountKobo = selectedTier ? selectedTier.price_kobo : show.ticket_price_kobo;
  // eslint-disable-next-line react-hooks/purity -- snapshot at render/open; server revalidates on initialize.
  const salesClosed = new Date(show.sales_close_at ?? show.start_at).getTime() <= Date.now();

  function afterPaymentSuccess(paidReference: string, monipayData?: unknown) {
    setStep("verifying");
    setReference(paidReference);
    const verifyCall =
      monipayData === undefined
        ? fetch(`/api/checkout/verify?reference=${encodeURIComponent(paidReference)}`)
        : fetch("/api/checkout/verify-monipay", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reference: paidReference, payload: monipayData ?? null }),
          });
    verifyCall
      .then((r) => r.json().then((verifyBody) => ({ ok: r.ok, verifyBody })))
      .then(({ ok, verifyBody }) => {
        if (ok && verifyBody.status === "success") {
          // Flip any ownership UI underneath immediately -- no reload needed.
          setStep("done");
          router.refresh();
        } else {
          setError(
            "We received your payment but couldn't confirm it yet — you'll still get a ticket. Keep your reference.",
          );
          setStep("error");
        }
      });
  }

  function checkStatus() {
    if (!reference) return;
    setChecking(true);
    fetch(`/api/checkout/verify?reference=${encodeURIComponent(reference)}`)
      .then((r) => r.json().then((b) => ({ ok: r.ok, body: b })))
      .then(({ ok, body }) => {
        if (ok && body.status === "success") {
          setStep("done");
          router.refresh();
        } else {
          setError("Still confirming — try again in a moment, or contact Preem support with your reference.");
        }
      })
      .catch(() => setError("Could not reach the server. Try again."))
      .finally(() => setChecking(false));
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (payingRef.current) return;
    payingRef.current = true;
    setError(null);
    setStep("submitting");

    const res = await fetch("/api/shows/ticket/initialize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        showId: show.id,
        tierId: selectedTierId,
        amountKobo,
        fanName,
        fanPhone,
        fanEmail,
      }),
    });
    const body = await res.json();

    if (!res.ok) {
      setError(body.error ?? "Something went wrong.");
      setStep("form");
      payingRef.current = false;
      return;
    }
    if (body.ticketCode) setTicketCode(body.ticketCode);

    // The server geo-routes the payment: Nigeria goes local (Monipay),
    // everyone else international (Squad). The client never chooses.
    if (body.gateway === "monipay") {
      try {
        await loadScript("https://js.monipay.ng/v2/inline.js");
      } catch {
        setError("Payment failed to load — try again.");
        setStep("form");
        payingRef.current = false;
        return;
      }
      if (!window.Monipay) {
        setError("Payment popup is still loading — try again in a second.");
        setStep("form");
        payingRef.current = false;
        return;
      }
      // Never stack popups: a live one on screen IS the open payment.
      // Its own onCancel/onError will release the guard.
      if (isMonipayPopupOpen()) return;
      new window.Monipay().checkout({
        key: body.publicKey,
        email: fanEmail,
        amount: body.amountKobo,
        metadata: { reference: body.reference },
        onCancel: () => {
          payingRef.current = false;
          setStep("form");
        },
        onError: (err) => {
          // Peel the errored popup off to land back on the live one beneath.
          const rescued = dismissNewestMonipayPopup();
          setError(
            rescued
              ? "You're back at your open payment — finish it there."
              : monipayPopupErrorMessage(err),
          );
          setStep("form");
          payingRef.current = false;
        },
        onSuccess: (data) => afterPaymentSuccess(body.reference, data),
      });
      return;
    }

    if (body.gateway === "squad") {
      // See BuyButton: the widget registers the transaction itself under our
      // transaction_ref, and onClose can fire after onSuccess -- only reset
      // when we are still waiting on it.
      try {
        await openSquadCheckout({
          publicKey: body.publicKey,
          email: fanEmail,
          amountKobo: body.amountKobo,
          reference: body.reference,
          customerName: fanName,
          onSuccess: () => afterPaymentSuccess(body.reference),
          onClose: () => {
            payingRef.current = false;
            setStep((current) => (current === "submitting" ? "form" : current));
          },
        });
      } catch {
        setError("Payment failed to load — try again.");
        setStep("form");
        payingRef.current = false;
      }
      return;
    }

    try {
      await loadScript("https://js.paystack.co/v1/inline.js");
    } catch {
      setError("Payment failed to load — try again.");
      setStep("form");
      payingRef.current = false;
      return;
    }
    if (!window.PaystackPop) {
      setError("Payment popup is still loading — try again in a second.");
      setStep("form");
      payingRef.current = false;
      return;
    }

    window.PaystackPop.setup({
      key: body.publicKey,
      email: fanEmail,
      amount: body.amountKobo,
      // Pin NGN: without this Paystack bills international cards in USD
      // (cents), which breaks the kobo-amount check in ticket verify.
      currency: "NGN",
      ref: body.reference,
      onClose: () => {
        payingRef.current = false;
        setStep("form");
      },
      callback: (transaction) => afterPaymentSuccess(transaction.reference),
    }).openIframe();
  }

  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          payingRef.current = false;
          setStep("form");
          prefillBuyerDetails();
        }}
      >
        Buy ticket
      </Button>

      {step !== "closed" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div ref={dialogRef} className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-line-strong bg-surface p-6 sm:max-w-2xl sm:p-8">
            <button
              type="button"
              onClick={() => setStep("closed")}
              aria-label="Close"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:text-paper"
            >
              ✕
            </button>
            {step === "done" ? (
              <div className="mx-auto w-full max-w-md text-center">
                <h3 className="mb-2 text-lg font-bold">You&apos;re going!</h3>
                <p className="mb-4 text-sm text-muted">
                  Your ticket to <strong className="text-paper">“{show.title}”</strong> is
                  confirmed{artistName ? ` by ${artistName}` : ""}. A receipt is on its way to{" "}
                  {fanEmail}.
                </p>
                <div className="mb-4 rounded-lg border border-line-strong bg-surface-2 p-4 text-left text-sm">
                  <div className="mb-1 flex justify-between gap-2">
                    <span className="text-muted">When</span>
                    <span className="text-right">{formatShowDate(show.start_at)}</span>
                  </div>
                  <div className="mb-1 flex justify-between gap-2">
                    <span className="text-muted">Where</span>
                    <span className="text-right">
                      {[show.venue, show.city].filter(Boolean).join(" · ") || "TBA"}
                    </span>
                  </div>
                  <div className="mt-2 border-t border-line pt-2 font-mono text-xs text-muted">
                    Reference {reference}
                  </div>
                  {ticketCode && (
                    <div className="mt-3 rounded-lg border border-accent/30 bg-accent/10 p-3 text-center">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-muted">
                        Entry pass code
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold text-accent">
                        {ticketCode}
                      </div>
                      <div className="mt-1 text-[10px] text-muted">
                        Show this code at the venue for entry
                      </div>
                    </div>
                  )}
                </div>
                <p className="mb-4 text-xs text-muted">
                  Keep your reference handy for entry.
                </p>
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={() => setStep("closed")}
                >
                  Close
                </Button>
              </div>
            ) : step === "error" ? (
              <PaymentRecovery
                error={error}
                reference={reference}
                checking={checking}
                onCheckStatus={checkStatus}
                onClose={() => setStep("closed")}
              />
            ) : (
              <form onSubmit={handlePay} className="sm:grid sm:grid-cols-2 sm:gap-x-8">
                <div>
                <h3 className="mb-1 text-base font-bold">{show.title}</h3>
                {hasTiers && (
                  <div className="mb-4 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">Choose a ticket</p>
                    {tiers!.map((t) => {
                      const tierLeft = Math.max(0, t.quantity - (t.soldCount ?? 0));
                      const tierSoldOut = (t.soldCount ?? 0) >= t.quantity;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={tierSoldOut}
                          onClick={() => setSelectedTierId(t.id)}
                          className={`flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition-colors ${
                            selectedTierId === t.id
                              ? "border-accent bg-accent/10"
                              : "border-line bg-surface-2/50 hover:border-line-strong"
                          } ${tierSoldOut ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <div className="flex items-center gap-2">
                            {t.design_image_path && (
                              <div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded bg-surface-2">
                                <Image
                                  src={t.design_image_path}
                                  alt={t.name}
                                  fill
                                  className="object-cover"
                                  sizes="32px"
                                />
                              </div>
                            )}
                            <div>
                              <span className="font-bold">{t.name}</span>
                              <span className="ml-2 text-xs text-muted capitalize">{t.design}</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold">{formatNaira(t.price_kobo)}</div>
                            <div className="text-[11px] text-muted">
                              {tierSoldOut ? "Sold out" : `${tierLeft} left`}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="mb-3 text-xs text-muted">
                  {formatShowDate(show.start_at)} ·{" "}
                  {[show.venue, show.city].filter(Boolean).join(", ") || "TBA"}
                </p>
                <p className="mb-4 text-xs text-muted">
                  General admission at the door. No refunds once a ticket is issued.
                </p>
                {amountKobo < MIN_CHECKOUT_KOBO && (
                  <p className="mb-4 rounded-lg border border-line bg-surface-2 p-3 text-xs text-[#ff4d6d]">
                    This ticket is priced below the {formatNaira(MIN_CHECKOUT_KOBO)} payment
                    minimum -- the artist needs to raise the price before it can be sold.
                  </p>
                )}
                {salesClosed && (
                  <p className="mb-4 rounded-lg border border-line bg-surface-2 p-3 text-xs text-muted">
                    Ticket sales for this show are closed.
                  </p>
                )}
                </div>
                <div>
                <Field label="Name">
                  <Input
                    required
                    value={fanName}
                    onChange={(e) => setFanName(e.target.value)}
                    placeholder="Your name"
                  />
                </Field>
                <Field label="Phone number">
                  <Input
                    required
                    type="tel"
                    value={fanPhone}
                    onChange={(e) => setFanPhone(e.target.value)}
                    placeholder="080..."
                  />
                </Field>
                <Field label="Email (for your ticket)">
                  <Input
                    required
                    type="email"
                    value={fanEmail}
                    onChange={(e) => setFanEmail(e.target.value)}
                    placeholder="you@email.com"
                    readOnly={emailLocked}
                    className={emailLocked ? "opacity-70" : ""}
                  />
                  {emailLocked && (
                    <p className="mt-1 text-[11px] text-muted">
                      Signed in — ticket goes to your account email.
                    </p>
                  )}
                </Field>
                </div>
                {error && <p className="mb-3 text-sm text-[#ff4d6d] sm:col-span-2 sm:mb-0">{error}</p>}
                <div className="sm:col-span-2">
                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full !py-4 !text-base"
                    disabled={
                      step === "submitting" ||
                      step === "verifying" ||
                      amountKobo < MIN_CHECKOUT_KOBO ||
                      salesClosed
                    }
                  >
                    {step === "submitting" ? (
                      <span className="inline-flex items-center gap-2">
                        <Spinner size="xs" tone="current" />
                      </span>
                    ) : step === "verifying" ? (
                      <span className="inline-flex items-center gap-2">
                        <Spinner size="xs" tone="current" /> Verifying…
                      </span>
                    ) : (
                      `Pay ${formatNaira(amountKobo)}`
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}