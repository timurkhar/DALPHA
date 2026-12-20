import type { Metadata } from "next";
import Link from "next/link";

import { LegalContactLink, LegalDocument } from "@/components/legal/legal-document";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms for using DALPHA and taking part in its rewards program.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of Service">
      <p>
        These terms apply when you use DALPHA and take part in its rewards program. By signing in you
        agree to them and to the <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2 id="the-service">The service</h2>
      <p>DALPHA is provided as is. Nothing on DALPHA is financial advice.</p>

      <h2 id="rewards-program">The rewards program</h2>
      <p>
        The rewards program is discretionary. Its rules, amounts and eligibility can change or stop at
        any time.
      </p>

      <h2 id="eligible-posts">Which posts count</h2>
      <p>
        Only your own posts count. Anti-abuse limits and duplicate checks apply, and rewards can be
        withheld for abuse or manipulation.
      </p>

      <h2 id="payouts">Payouts</h2>
      <p>
        Payouts are made in SOL to the address you provide. You are responsible for that address being
        correct and yours. On-chain transfers are irreversible.
      </p>

      <h2 id="no-guarantees">No guarantees</h2>
      <p>
        There is no guarantee of reward amounts or timing. Taxes on anything you receive are your
        responsibility.
      </p>

      <h2 id="your-x-account">Your X account</h2>
      <p>You need an X account to take part, and you must follow X&apos;s rules.</p>

      <h2 id="liability">Liability</h2>
      <p>DALPHA&apos;s liability is limited to the extent the law allows.</p>

      <h2 id="changes-and-contact">Changes and contact</h2>
      <p>
        We may change these terms. The effective date at the top of this page shows the current version.
        For questions, send a DM to <LegalContactLink /> on X.
      </p>
    </LegalDocument>
  );
}
