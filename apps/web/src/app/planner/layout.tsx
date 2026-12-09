import type { ReactNode } from "react";
import { pageMetadata } from "../seo";

export const metadata = pageMetadata("Rooftop Solar Planner for India", "Measure your roof, estimate solar generation and check local tariffs and installation costs.", "/planner");

export default function Layout({ children }: { children: ReactNode }) { return children; }
