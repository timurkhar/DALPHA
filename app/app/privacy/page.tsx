import type { Metadata } from "next";
import Link from "next/link";

import { LegalContactLink, LegalDocument } from "@/components/legal/legal-document";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What DALPHA receives when you sign in with X, what it stores and how reward data is processed.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy Policy">
      <p>
        This policy explains what DALPHA receives and stores when you use this site and sign in with X,
        and how that data is used for the rewards program.
      </p>

      <h2 id="sign-in-with-x">What we receive when you sign in with X</h2>
      <p>
        When you sign in with X, we receive your X user id, username, display name and profile image.
      </p>
      <p>
        We do not receive your email address, your password or your direct messages. We cannot post,
        follow or send messages for you.
      </p>

      <h2 id="what-we-store">What we store</h2>
      <ul>
        <li>A sign-in session, kept for up to 7 days.</li>
        <li>Your payout address, which is a public Solana address.</li>
        <li>The links to posts you submit.</li>
      </ul>

      <h2 id="scoring-rewards">How we score rewards</h2>
      <p>
        To score rewards we process public X posts and account activity. That processing goes through
        our data providers (the X API and TwitterAPI.io), Solana RPC providers, and AI model providers
        that analyse the text of public posts.
      </p>

      <h2 id="on-chain-payouts">On-chain payouts</h2>
      <p>Rewards paid on-chain are public and permanent. Anyone can see them, and they cannot be removed.</p>

      <h2 id="selling-data">Selling data</h2>
      <p>We do not sell data.</p>

      <h2 id="your-choices">Revoking access and deleting your data</h2>
      <p>
        You can revoke DALPHA&apos;s access at any time in X under Settings → Security and account access
        → Apps and sessions → Connected apps.
      </p>
      <p>
        To ask us to delete the data we store about you, send a DM to <LegalContactLink /> on X.
      </p>

      <h2 id="changes">Changes to this policy</h2>
      <p>
        We may change this policy. The effective date at the top of this page shows the current version.
        The <Link href="/terms">Terms</Link> cover how the rewards program works.
      </p>
    </LegalDocument>
  );
}
