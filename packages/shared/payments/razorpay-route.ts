/** Settlement preview only. Route transfers require an onboarded linked account. */
export function settlementSplit(grossInr: number, commissionPct: number) {
  if (!Number.isFinite(grossInr) || grossInr < 0 || !Number.isFinite(commissionPct) || commissionPct < 3 || commissionPct > 8) {
    throw new RangeError("Invalid settlement amount or commission rate");
  }
  const commissionInr = Math.round(grossInr * commissionPct / 100);
  return { commissionInr, partnerPayoutInr: grossInr - commissionInr };
}
