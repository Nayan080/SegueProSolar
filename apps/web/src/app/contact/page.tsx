import { pageMetadata } from "../seo";
import { ContactForm } from "./form";

export const metadata = pageMetadata("Contact Solar Planning Support", "Contact SegueProSolar for help with rooftop planning, solar equipment or an order request.", "/contact");

export default function Contact() {
  const support = process.env.WHATSAPP_SUPPORT_NUMBER;
  return <main className="wrap workspace reading-page"><h1>Contact SegueProSolar</h1>
    <p>Ask about your solar plan, a store order request, or how we handle your data. Include an existing reference if you have one.</p>
    {support && /^\d{10,15}$/.test(support) && <a className="button button-outline" href={`https://wa.me/${support}`}>WhatsApp support</a>}
    <ContactForm/>
  </main>;
}
