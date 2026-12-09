import Link from "next/link";

export default function Terms() {
  return <main className="wrap workspace reading-page"><h1>Terms of Service</h1>
    <h2>Planning estimates</h2><p>Estimates, inventory and installer eligibility require confirmation. Generation, savings, equipment prices and incentives depend on site conditions, equipment, tariffs and authority approval.</p>
    <h2>Orders and payments</h2><p>Checkout submits an order request with a proposed payment schedule. Confirm warranty, payment and cancellation terms with the fulfilling partner before purchase.</p>
    <h2>Government incentives</h2><p>Check eligibility and take any application steps through the <a href="https://pmsuryaghar.gov.in/">official PM Surya Ghar portal</a>. See our <Link href="/subsidy-disclaimer">subsidy disclaimer</Link> for estimate conditions.</p>
  </main>;
}
