"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, number } from "@segueprosolar/shared";
import type { Estimate } from "@segueprosolar/shared";
import { useReducedMotion } from "motion/react";

export function SolarCharts({ model }: { model: Estimate }) {
  const animate = !useReducedMotion();
  return <>
    <section className="panel chart-panel"><h3>Monthly generation <span>kWh</span></h3>
      <ResponsiveContainer width="100%" height={218} minWidth={0}><BarChart data={model.monthly} margin={{ left: 0, right: 12 }}>
        <CartesianGrid vertical={false} stroke="#e6ece7" strokeDasharray="3 3"/><XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false}/>
        <Tooltip formatter={(value) => [`${number(Number(value))} kWh`, "Generation"]} cursor={{ fill: "#e8f4ee" }}/><Bar dataKey="kwh" fill="#10A777" radius={[4, 4, 0, 0]} isAnimationActive={animate}/>
      </BarChart></ResponsiveContainer>
    </section>
    <section className="panel chart-panel"><h3>25-year cumulative cash flow</h3>
      <ResponsiveContainer width="100%" height={218} minWidth={0}><AreaChart data={model.cashFlow} margin={{ right: 14 }}>
        <defs><linearGradient id="cash-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#10B981" stopOpacity={.36}/><stop offset="1" stopColor="#10B981" stopOpacity={.03}/></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#e6ece7" strokeDasharray="3 3"/><XAxis dataKey="year" interval="preserveStartEnd" minTickGap={6} tick={{ fontSize: 11 }} axisLine={false} tickLine={false}/><YAxis width={64} tickFormatter={(n) => Math.abs(n) >= 100000 ? `₹${number(n / 100000, 1)}L` : `₹${number(n / 1000)}k`} tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/>
        <Tooltip labelFormatter={(year) => `Year ${year}`} formatter={(value) => [money(Number(value)), "Cash flow"]}/><Area dataKey="total" stroke="#0D8A65" strokeWidth={2} fill="url(#cash-fill)" isAnimationActive={animate}/>
      </AreaChart></ResponsiveContainer>
      {model.roi25 !== null && <p className="compact"><strong>{number(model.roi25)}%</strong> modelled return on initial outlay at year 25.</p>}
      <p className="muted compact">Assumes 0.5% annual output degradation, 3% tariff escalation, and annual maintenance of 0.8% of installed cost. Undiscounted.</p>
    </section>
  </>;
}
