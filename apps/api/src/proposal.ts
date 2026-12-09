import { jsPDF } from "jspdf";
import type { DealerMatch, Estimate, Point, Site } from "@segueprosolar/shared";

const inr = (value: number) => `INR ${Math.round(value).toLocaleString("en-IN")}`;
export function createProposal(site: Site, area: number | null, polygon: Point[], model: Estimate, matches: DealerMatch[], source: string) {
  const doc = new jsPDF({ putOnlyUsedFonts: true });
  doc.setProperties({ title: "SegueProSolar Site Proposal", author: "SegueProSolar" });
  doc.setFillColor("#0B3B3C");
  doc.rect(0, 0, 210, 43, "F");
  doc.setTextColor("#FFFFFF");
  doc.setDrawColor("#F59E0B");
  doc.setLineWidth(.55);
  doc.lines([[1.5, -2.2], [3, 0], [1.5, 2.2]], 16, 13, [1, 1], "S");
  doc.line(19, 9, 19, 10.4);
  doc.setDrawColor("#E9FAEB");
  doc.lines([[6, 0], [1.5, 3], [-9, 0], [1.5, -3]], 16, 14, [1, 1], "S");
  doc.line(15.3, 15.5, 22.7, 15.5);
  doc.line(19, 14, 19, 17);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("SeguePro", 26, 15);
  doc.setTextColor("#F59E0B");
  doc.text("Solar", 26 + doc.getTextWidth("SeguePro"), 15);
  doc.setTextColor("#FFFFFF");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(24);
  doc.text("Your solar proposal", 16, 31);
  doc.setTextColor("#0F172A");
  doc.setFontSize(10);
  const title = site.name.replace(/[^\x20-\x7E]/g, "").trim() || site.city.replace(/[^\x20-\x7E]/g, "") || "Selected site";
  doc.text(doc.splitTextToSize(title, 120).slice(0, 2), 16, 54);
  doc.text(`${site.lat.toFixed(5)} N, ${site.lng.toFixed(5)} E | ${area === null ? "Area unmeasured" : `${area.toFixed(1)} square metres`}`, 16, 66);
  doc.text(`${model.kw.toFixed(1)} kW  /  ${model.annualKwh.toLocaleString("en-IN")} kWh per year`, 16, 74);
  doc.text(`Solar resource: ${source}`, 16, 82);
  if (polygon.length >= 3) {
    const lng = polygon.map((point) => point.lng);
    const lat = polygon.map((point) => point.lat);
    const x0 = Math.min(...lng), y0 = Math.min(...lat);
    const xFactor = Math.cos(site.lat * Math.PI / 180);
    const scale = 35 / Math.max((Math.max(...lng) - x0) * xFactor, Math.max(...lat) - y0, 1e-9);
    doc.setDrawColor("#10B981");
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      doc.line(151 + (a.lng - x0) * xFactor * scale, 88 - (a.lat - y0) * scale, 151 + (b.lng - x0) * xFactor * scale, 88 - (b.lat - y0) * scale);
    });
  }
  let y = 95;
  function heading(label: string) {
    doc.setFillColor("#E7F2ED");
    doc.rect(16, y - 5, 178, 9, "F");
    doc.setFont("helvetica", "bold");
    doc.text(label, 19, y + 1);
    doc.setFont("helvetica", "normal");
    y += 11;
  }
  function line(label: string, value: string) {
    doc.text(label.replace(/[^\x20-\x7E]/g, " "), 19, y);
    doc.text(value, 191, y, { align: "right" });
    y += 6.3;
  }
  heading("Budget and incentives");
  model.bom.forEach((row) => line(row.name, inr(row.amount)));
  line("Turnkey estimate", inr(model.gross));
  line("PM Surya Ghar estimate", inr(model.central));
  line("State subsidy estimate", inr(model.state));
  line("Estimated outlay after subsidies", inr(model.net));
  line("Potential GST credit / first-year tax shield", `${inr(model.gstCredit)} / ${inr(model.firstYearTaxShield)}`);
  y += 4;
  heading("25-year projection");
  line("First-year gross bill savings", inr(model.savings));
  line("Projected payback", model.payback === null ? "Outside projection" : `${model.payback.toFixed(1)} years`);
  line("Year 25 cumulative cash flow", inr(model.cashFlow[25].total));
  line("25-year return on initial outlay", model.roi25 === null ? "Unavailable" : `${model.roi25.toFixed(0)}%`);
  y += 4;
  heading("Nearby dealer matches");
  if (!matches.length) line("No matching dealers for this system size and site.", "");
  matches.slice(0, 3).forEach((dealer) => line(dealer.name, `${dealer.km.toFixed(0)} km  |  ${inr(dealer.net)}`));
  doc.setFontSize(8);
  doc.setTextColor("#495c5a");
  doc.text(doc.splitTextToSize("Planning estimates. Confirm DISCOM, product eligibility, GST and terms directly. Vendor distances use approximate listing locations.", 175), 16, 284);
  return doc.output("arraybuffer");
}
