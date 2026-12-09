import Link from "next/link";

export default function Privacy() {
  return <main className="wrap workspace reading-page"><h1>Privacy Policy</h1>
    <h2>What we collect and why</h2>
    <p>We use the location and measurements you provide to estimate solar capacity. When you submit an enquiry or order request, we use your contact details, project information and messages to respond or coordinate fulfilment. Your browser asks permission before sharing its location.</p>
    <h2>When information is shared</h2>
    <p>Map and address lookups use third-party providers. If you consent to send a quote or site-visit request, we may share the information needed to respond with an installation partner. WhatsApp opens when you choose to share or contact support.</p>
    <h2>Your choices and requests</h2>
    <p>You can decline location access and enter an address manually. Use our <Link href="/contact">contact form</Link> to request access, correction, erasure or withdrawal of consent, or to raise a privacy concern. Include an enquiry or order reference if available and avoid sending identity or payment documents.</p>
  </main>;
}
