"use client";

import { BrandLogo } from "./brand-logo";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="wrap workspace reading-page"><BrandLogo/><h1>Something went wrong</h1>
    <p>Try opening this page again. If the problem continues, return to the homepage or contact us.</p>
    <div className="store-tabs"><button type="button" className="button button-dark" onClick={reset}>Try again</button><a href="/" className="button button-outline">Home</a><a href="/contact" className="button button-outline">Contact</a></div>
  </main>;
}
