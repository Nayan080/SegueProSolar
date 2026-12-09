import { localities } from "../../localities";
import { socialCard } from "../../../social-card";

export const alt = "SegueProSolar locality rooftop solar planning";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ city: string; locality: string }> }) {
  const { city, locality } = await params;
  const record = localities.find(row => row[0] === city && row[1] === locality);
  return socialCard(record ? `Rooftop solar in ${record[2]}` : "Plan rooftop solar in Delhi and NCR",
    record ? `${record[5]} · Compare indicative costs and solar savings` : "Compare indicative costs and solar savings");
}
