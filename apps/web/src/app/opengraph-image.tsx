import { socialCard } from "./social-card";

export const alt = "SegueProSolar rooftop planning and solar savings in Delhi and India";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return socialCard("Plan rooftop solar with confidence", "Delhi & India · Size your system and compare estimated savings");
}
