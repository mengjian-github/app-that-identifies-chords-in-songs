"use client";

// The contact form: posts to the site's own Worker (/api/_site/contact),
// which stores the message in D1, and reports the outcome in the status line.

import { useState, type FormEvent } from "react";

export default function ContactForm({ statusEmpty }: { statusEmpty: string }) {
  const [status, setStatus] = useState(statusEmpty);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus("Sending…");
    try {
      const data = new FormData(form);
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (response.ok && body.ok) {
        setStatus("Message stored — we reply within two working days.");
        form.reset();
      } else {
        setStatus(body.error ? `Not sent: ${body.error}` : "Not sent — please try again.");
      }
    } catch {
      setStatus("Not sent — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ss-contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <label className="ss-field">
        <span className="ss-field-label">Your email</span>
        <input
          className="ss-field-control"
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
        />
      </label>
      <label className="ss-field">
        <span className="ss-field-label">Message</span>
        <textarea
          className="ss-field-control"
          name="message"
          rows={6}
          required
          placeholder="What is the song, and what went wrong?"
        />
      </label>
      <button className="ss-button ss-contact-send" type="submit" disabled={busy} aria-busy={busy}>
        Send message
      </button>
      <p className="ss-contact-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
