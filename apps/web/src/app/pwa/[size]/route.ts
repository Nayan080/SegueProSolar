import { createElement } from "react";
import { ImageResponse } from "next/og";
import { BrandMark } from "../../brand-logo";

const sizes = ["192", "512"] as const;
export const dynamicParams = false;
export function generateStaticParams() { return sizes.map(size => ({ size })); }

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (!sizes.some(value => value === size)) return new Response(null, { status: 404 });
  const width = Number(size);
  return new ImageResponse(createElement("div", {
    style: { display: "flex", width, height: width, alignItems: "center", justifyContent: "center", background: "#0B3B3C" },
  }, createElement(BrandMark, { size: Math.round(width * .78) })), { width, height: width });
}
