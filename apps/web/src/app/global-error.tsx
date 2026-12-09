"use client";

import "./globals.css";
import ErrorPage from "./error";

export default function GlobalError(props: { reset: () => void }) {
  return <html lang="en-IN"><body><ErrorPage reset={props.reset}/></body></html>;
}
