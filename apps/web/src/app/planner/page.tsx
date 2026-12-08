import { Suspense } from "react";
import Planner from "./planner";

export default function PlannerPage() {
  return <Suspense fallback={<main className="wrap workspace"><h1>Solar planner</h1><p>Loading the workspace…</p></main>}><Planner/></Suspense>;
}
