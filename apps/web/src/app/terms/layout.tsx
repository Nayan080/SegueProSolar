import type { ReactNode } from "react";
import { pageMetadata } from "../seo";

export const metadata = pageMetadata("Terms of Service", "Terms for using SegueProSolar estimates, enquiries and online solar order requests.", "/terms");

export default function Layout({ children }: { children: ReactNode }) { return children; }
