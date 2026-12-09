const panels = <g stroke="#A8DED2" strokeWidth="3" strokeLinejoin="round">
  <path d="M21 24h107l15 62H7z" fill="#1B6466"/><path d="M12 63h126M17 43h116M48 24l-8 62m33-62v62m30-62 8 62" fill="none"/>
</g>;
const inverter = <g><rect x="0" y="0" width="63" height="78" rx="10" fill="#FAFBF9" stroke="#A8DED2" strokeWidth="3"/>
  <rect x="12" y="16" width="39" height="20" rx="4" fill="#0B3B3C"/><path d="M21 49h21m-16 9h10" stroke="#1B6466" strokeWidth="3"/></g>;

export function ProductArt({ category }: { category: string }) {
  let subject;
  switch (category) {
    case "hybrid_battery":
      subject = <><g transform="translate(33 38) scale(.73)">{panels}</g><g transform="translate(146 30) scale(.58)">{inverter}</g>
        <rect x="189" y="39" width="48" height="54" rx="6" fill="#A8DED2"/><path d="M213 48l-8 13h7l-3 13 12-16h-8z" fill="#0B3B3C"/></>;
      break;
    case "inverter": subject = <g transform="translate(105 21) scale(1.12)">{inverter}</g>; break;
    case "accessory":
      subject = <><path d="M110 103V43l35-12" stroke="#FAFBF9" strokeWidth="6" fill="none"/><path d="M139 24h53l-9 15h-48z" fill="#A8DED2"/><path d="M145 42l-18 28h69l-15-28z" fill="#F59E0B" opacity=".55"/></>;
      break;
    case "bulk":
      subject = <><g transform="translate(50 25) scale(1.05)">{panels}</g><path d="M51 105h160m-150 8h140m-128-8v8m55-8v8m56-8v8" stroke="#F59E0B" strokeWidth="5"/></>;
      break;
    case "module": subject = <g transform="translate(45 8) scale(1.17)">{panels}</g>; break;
    default:
      subject = <><g transform="translate(27 27) scale(.98)">{panels}</g><g transform="translate(178 37) scale(.8)">{inverter}</g></>;
  }
  return <svg className="product-art" width="270" height="130" viewBox="0 0 270 130" aria-hidden="true" fill="none">
    <rect width="270" height="130" rx="12" fill="#0B3B3C"/><circle cx="215" cy="18" r="37" fill="#F59E0B" opacity=".15"/>
    <path d="M21 105h228" stroke="#6DA699" strokeOpacity=".5"/>{subject}
  </svg>;
}
