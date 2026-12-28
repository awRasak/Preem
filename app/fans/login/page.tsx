"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/Button";
import { Field, Input } from "@/components/Field";
import { Spinner } from "@/components/Loader";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/fans";

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true },
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setStep("code");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-12">
      <h1 className="mb-2 text-2xl font-bold">Sign up / Log in</h1>
      <p className="mb-6 text-sm text-muted">
        Create a free fan account to buy music, keep your library, and follow
        artists. We&apos;ll email you a one-time code.
      </p>

      {step === "email" ? (
        <form onSubmit={sendCode} className="space-y-4">
          <Field label="Email">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoFocus
            />
          </Field>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <Button type="submit" variant="primary" disabled={loading} className="w-full">
            {loading ? <Spinner /> : "Send code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="space-y-4">
          <p className="text-sm text-muted">
            We sent a code to <strong>{email}</strong>.
          </p>
          <Field label="Code">
            <Input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              required
              autoFocus
            />
          </Field>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <Button type="submit" variant="primary" disabled={loading} className="w-full">
            {loading ? <Spinner /> : "Verify"}
          </Button>
          <button
            type="button"
            className="block w-full text-center text-xs text-muted underline"
            onClick={() => setStep("email")}
          >
            Use a different email
          </button>
        </form>
      )}

      <div className="mt-8 border-t border-line pt-6 text-center text-sm text-muted">
        Already bought before?{" "}
        <a href="/fans" className="text-paper underline">
          Look up by phone &amp; email
        </a>
      </div>
    </main>
  );
}

export default function FansLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
