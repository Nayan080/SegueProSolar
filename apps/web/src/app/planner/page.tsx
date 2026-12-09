import { Suspense } from "react";
import Loading from "./loading";
import Planner from "./planner";

export default function PlannerPage() {
  return <Suspense fallback={<Loading/>}><Planner/></Suspense>;
}
