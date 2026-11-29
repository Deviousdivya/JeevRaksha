import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of use" };

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-8">
    <h2 className="text-xl font-bold">{title}</h2>
    <div className="mt-2 space-y-3 leading-relaxed text-ink-700">{children}</div>
  </section>
);

export default function Terms() {
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-extrabold">Terms of use</h1>
      <p className="mt-2 text-sm text-ink-500">The short rules for using JeevRaksha.</p>
      <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        Operators: this is a template. Have it reviewed by a lawyer and add your organisation&apos;s legal name, jurisdiction and contact details before launch.
      </p>

      <Section title="This is not an emergency service">
        <p>JeevRaksha helps coordinate volunteers, NGOs and veterinarians. It does not guarantee that anyone will respond, or how fast. If an animal or a person is in immediate danger, call your local emergency number, animal helpline or the nearest veterinarian as well.</p>
      </Section>

      <Section title="Keep yourself safe">
        <p>Never put yourself at risk. Do not touch injured, frightened or aggressive animals, enter water, traffic, wells or burning areas, or give food, water or medicine unless a professional tells you to. Wait for trained responders.</p>
      </Section>

      <Section title="Reporting honestly">
        <p>Report only real situations, with accurate locations and descriptions. Fake, abusive or repeated spam reports waste scarce rescue capacity, may be flagged and removed, and your network may be blocked.</p>
      </Section>

      <Section title="Organisations">
        <p>Organisations must provide accurate registration details, keep their team and availability up to date, respond to cases responsibly, treat animals humanely and comply with applicable animal-welfare law. Approval can be revoked at any time. Responders must keep reporters&apos; personal details confidential and use them only to resolve the case.</p>
      </Section>

      <Section title="Content you submit">
        <p>You confirm you have the right to submit the photos and text you upload and that they do not contain unlawful or abusive material. You allow the platform to display them to the responders handling the case and, in anonymised form, in the animal&apos;s record.</p>
      </Section>

      <Section title="No warranty, limited liability">
        <p>The service is provided &ldquo;as is&rdquo;. AI and automated triage are decision aids and can be wrong; trained humans make the final decisions. To the extent the law allows, the operators are not liable for losses arising from the use of, or inability to use, the platform.</p>
      </Section>

      <Section title="Changes">
        <p>We may update these terms. Continued use means you accept the updated terms.</p>
      </Section>
    </article>
  );
}
