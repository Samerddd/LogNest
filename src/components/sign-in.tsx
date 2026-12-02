"use client";

import { Layers3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, json, message } from "./api";

export function SignIn() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setBusy(true);
    setError("");
    try {
      await api("/api/v1/session", json({ password }));
      router.refresh();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-page">
    <section className="panel auth-panel">
      <div className="brand"><span className="brand-icon"><Layers3 size={20} /></span> LogNest</div>
      <h1>Sign in</h1>
      <p className="muted">Enter your workspace operator password.</p>
      <form onSubmit={signIn}>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {error && <p className="failure" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </section>
  </main>;
}
