import { ImageResponse } from "next/og";
import { BrandMark } from "./brand-logo";

export function socialCard(headline: string, detail: string) {
  return new ImageResponse(<div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between",
    width: "100%", height: "100%", padding: 68, background: "#0B3B3C", color: "#FAFBF9" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 700 }}>
      <BrandMark size={62}/>SegueProSolar
    </div>
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.04 }}>{headline}</div>
      <div style={{ color: "#FFD277", fontSize: 30 }}>{detail}</div>
    </div>
    <div style={{ display: "flex", paddingTop: 16, borderTop: "1px solid #759D93", fontSize: 22 }}>segueprosolar.vercel.app</div>
  </div>, { width: 1200, height: 630 });
}
