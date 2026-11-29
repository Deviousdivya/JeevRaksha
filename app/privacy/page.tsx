import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy" };

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-8">
    <h2 className="text-xl font-bold">{title}</h2>
    <div className="mt-2 space-y-3 leading-relaxed text-ink-700">{children}</div>
  </section>
);

export default function Privacy() {
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-extrabold">Privacy policy</h1>
      <p className="mt-2 text-sm text-ink-500">How JeevRaksha handles the information you give us. Plain language, no tricks.</p>
      <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        Operators: this is a good-faith template describing what the software actually does. Have it reviewed against the privacy law that applies where you operate (for example India&apos;s DPDP Act) and add your organisation&apos;s legal name and contact details before launch.
      </p>

      <Section title="What we collect">
        <p><b>When you report an animal:</b> the animal&apos;s species and condition, your description, its location (GPS or the address you pick), an optional photo, your phone number, and optionally your name and email. We also create a private reporter key, shown only to you, that lets you message the rescue team or erase your data.</p>
        <p><b>When an organisation registers:</b> organisation name, registration or licence number, contact person, email, phone, address and base location, team members&apos; first names, vehicles, and a password (stored only as a salted hash).</p>
        <p><b>Technical data:</b> your IP address is used briefly for abuse limiting (rate limits). Staff sign-in uses one essential cookie. We do not use advertising or tracking cookies. Privacy-friendly, cookieless page-view analytics may be used to measure traffic.</p>
      </Section>

      <Section title="Why we use it">
        <p>Only to get help to the animal: to triage the case, find the nearest verified responder, let responders find the animal, coordinate rescue and treatment, show you progress, prevent fake or duplicate reports, and keep an audit trail for accountability.</p>
      </Section>

      <Section title="Who sees it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>Your phone number and name</b> are visible only to the NGO that accepted your case, a vet it refers the animal to, and platform administrators. Other organisations see only an approximate map pin and case summary.</li>
          <li><b>The public tracking page</b> (anyone who has your case ID) shows the animal, its status and approximate location. It never shows your name, phone or email.</li>
          <li><b>Messages</b> between you and responders happen inside the platform so neither side has to share a phone number.</li>
        </ul>
      </Section>

      <Section title="Service providers that process data for us">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Hosting and database: Vercel and Neon (Postgres).</li>
          <li>Maps, address search and routing: OpenStreetMap-based services (OpenFreeMap, Photon, OSRM) and Esri satellite imagery. They receive the coordinates or search text needed to draw a map, find an address or compute a route.</li>
          <li>Email (only if you give an email address, or for staff account emails): Resend.</li>
          <li>AI review (only where the operator has enabled it): your report text and photo are sent to Anthropic&apos;s Claude API to help assess urgency. The AI can only raise urgency, never lower it, and does not make final decisions.</li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <p>Personal details on a case (name, phone, email, messages) are automatically erased 30 days after the case is closed (operators can change this). The anonymous rescue record - species, condition, treatment and outcome - is kept so the animal&apos;s history and platform statistics remain accurate.</p>
      </Section>

      <Section title="Your choices">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><b>Erase your data any time:</b> open your case with your private link and choose &ldquo;Delete my data&rdquo;. It removes your name, phone, email, photo and messages immediately.</li>
          <li>Ask the platform administrator to correct or delete anything else we hold about you.</li>
          <li>Reports are voluntary. You can use the platform without giving a name or email.</li>
        </ul>
      </Section>

      <Section title="Security">
        <p>Traffic is encrypted (HTTPS). Passwords are hashed with scrypt. Staff access is role-based and enforced on the server. Staff actions are recorded in an audit log. No system is perfectly secure; if we learn of a breach affecting you, we will tell you and the relevant authority as the law requires.</p>
      </Section>

      <Section title="Children and changes">
        <p>JeevRaksha is not directed at children under 13. We will update this page when practices change and show the date of the latest revision.</p>
      </Section>
    </article>
  );
}
