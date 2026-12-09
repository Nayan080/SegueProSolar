import type { ReactNode } from "react";
import { pageMetadata } from "../seo";

export const metadata = pageMetadata("Privacy Policy", "How SegueProSolar uses site, contact and order information, and how to exercise your privacy choices.", "/privacy");

export default function Layout({ children }: { children: ReactNode }) { return children; }
