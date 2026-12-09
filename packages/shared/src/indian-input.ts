export const indianPinPattern = /^[1-9][0-9]{5}$/;
export const indianMobilePattern = /^(?:\+91[ -]?)?[6-9][0-9]{9}$/;

export function invalidPinQuery(value: string) {
  const trimmed = value.trim();
  return /^[0-9\s-]+$/.test(trimmed) && !indianPinPattern.test(trimmed);
}
