"use client";
import { useState } from "react";

type Vendor = { name: string; status: string; source: string | null };
export function VendorCheck() {
  const [result, setResult] = useState<Vendor[]>();
  const [status, setStatus] = useState("");
  return <section className="panel vendor-check"><h2>Check Any Solar Vendor</h2>
    <form onSubmit={async event => {
      event.preventDefault();
      const query = String(new FormData(event.currentTarget).get("vendor") ?? "").trim();
      setStatus("Searching…"); setResult(undefined);
      try {
        const response = await fetch("/api/vendors?q=" + encodeURIComponent(query));
        if (!response.ok) throw new Error();
        setResult((await response.json()).vendors); setStatus("");
      } catch { setStatus("Vendor lookup is temporarily unavailable."); }
    }}><label>Vendor name <input name="vendor" required minLength={3} maxLength={100}/></label> <button className="button button-outline">Check vendor</button></form>
    {status && <p role="status">{status}</p>}
    {result && (result.length ? <ul>{result.map(vendor => <li key={vendor.name + vendor.status}>{vendor.name} · {vendor.status}
      {vendor.source && <a href={vendor.source} rel="noreferrer"> Source</a>}</li>)}</ul> : <p>No match in our records. Verify with the official portal.</p>)}
    <a href="https://pmsuryaghar.gov.in/">Verify on PM Surya Ghar</a>
  </section>;
}
