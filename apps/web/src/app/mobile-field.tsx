import { useId } from "react";

export function MobileField() {
  const id = useId();
  return <label className="mobile-field" htmlFor={id}>Mobile number
    <span className="mobile-field-control"><span aria-hidden="true">+91</span>
      <input id={id} name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[6-9][0-9]{9}"
        minLength={10} maxLength={10} title="Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9." required
        aria-describedby={id + "-hint"}/>
    </span>
    <small id={id + "-hint"}>Enter 10 digits starting with 6, 7, 8 or 9.</small>
  </label>;
}
