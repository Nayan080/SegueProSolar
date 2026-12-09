import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { discoms, matchDealers, money } from "@segueprosolar/shared";

const localities = [
  ["delhi","saket","Saket",28.5245,77.2066,"BRPL"],
  ["delhi","rohini","Rohini",28.732,77.104,"TPDDL"],
  ["delhi","dwarka","Dwarka",28.592,77.046,"BRPL"],
  ["delhi","laxmi-nagar","Laxmi Nagar",28.6325,77.278,"BYPL"],
  ["delhi","connaught-place","Connaught Place",28.6315,77.2167,"NDMC"],
  ["delhi","janakpuri","Janakpuri",28.622,77.088,"BRPL"],
  ["delhi","vasant-kunj","Vasant Kunj",28.528,77.153,"BRPL"],
  ["delhi","pitampura","Pitampura",28.699,77.133,"TPDDL"],
  ["ghaziabad","ghaziabad","Ghaziabad",28.6692,77.4538,"PVVNL"],
  ["noida","noida","Noida",28.571,77.326,"PVVNL"],
] as const;

type Props = { params: Promise<{ city: string; locality: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return localities.map(([city, locality]) => ({ city, locality })); }
async function resolve({ params }: Props) {
  const { city, locality } = await params;
  return localities.find(row => row[0] === city && row[1] === locality) ?? notFound();
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const [, , name, , , code] = await resolve(props);
  return { title: `3 kW Solar Price & Subsidy in ${name} (${code}) | SegueProSolar`,
    description: `Check indicative ${code} tariffs and solar incentives and compare rooftop installers near ${name}.` };
}
export default async function LocalSolar(props: Props) {
  const [, , name, lat, lng, code] = await resolve(props);
  const utility = discoms.find(entry => entry.code === code)!;
  const question = `Which DISCOM should I check for a rooftop in ${name}?`;
  const answer = `${utility.name} (${code}) is the suggested utility. Confirm the DISCOM printed on your bill.`;
  const dealers = matchDealers({ point: { lat, lng }, kw: 3,
    segment: "residential", discomCode: code, central: 78000, state: 0, radius: 100, eligibleOnly: false, sort: "distance" }).slice(0, 3);
  const faq = { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: [{ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } }] };
  return <main className="wrap workspace reading-page"><h1>3 kW solar price and subsidy in {name}</h1>
    <p>{utility.name} · indicative household tariff {money(utility.homeRate)}/kWh</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Indicative residential support"><table><caption>Indicative residential support</caption><tbody>
      <tr><th scope="row">PM Surya Ghar</th><td>Up to ₹78,000</td></tr>
      <tr><th scope="row">State capital incentive</th><td>Up to {money(utility.state === "Delhi" ? 78000 : utility.stateCap)} if eligible</td></tr>
    </tbody></table></div>
    <h2>Nearby installers</h2><ul>{dealers.map(dealer => <li key={dealer.id}>{dealer.name}</li>)}</ul>
    <Link href={`/planner?lat=${lat}&lng=${lng}`} className="button button-dark">Plan solar in {name}</Link>
    <h2>{question}</h2><p>{answer}</p>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replaceAll("<", "\\u003c") }}/>
  </main>;
}
