"use client";

import Link from "next/link";
import { useState } from "react";
import { MobileField } from "../mobile-field";

export function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; ok: boolean }>();

  return <form className="panel contact-form" onSubmit={async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetch("/api/leads/contact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), phone: data.get("phone"),
          message: data.get("message"), consent: data.get("consent") === "on" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The enquiry could not be sent.");
      setResult({ message: `Enquiry received. Reference ${payload.id}.`, ok: true });
      form.reset();
    } catch (error) {
      setResult({ message: error instanceof Error ? error.message : "The enquiry could not be sent.", ok: false });
    } finally { setBusy(false); }
  }}>
    <label>Name<input name="name" autoComplete="name" minLength={2} maxLength={100} required/></label>
    <MobileField/>
    <label>How can we help?<textarea name="message" rows={5} minLength={10} maxLength={2000} required/></label>
    <label><input type="checkbox" name="consent" required/> I agree to share these details so SegueProSolar can respond. <Link href="/privacy">Privacy Policy</Link></label>
    <button className="button button-dark" disabled={busy}>{busy ? "Sending…" : "Send enquiry"}</button>
    {result && <p role={result.ok ? "status" : "alert"}>{result.message}</p>}
  </form>;
}
