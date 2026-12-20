import type { Metadata } from "next";
import Image from "next/image";

import styles from "./coming-soon.module.css";

export const metadata: Metadata = {
  title: "Coming soon",
  description: "Cognitive intelligence for the crypto trenches.",
  openGraph: {
    title: "DALPHA — Coming soon",
    description: "Cognitive intelligence for the crypto trenches.",
    type: "website",
    url: "/coming-soon",
    images: [{ url: "/dalpha-social-preview.svg", width: 1731, height: 909, alt: "DALPHA — Where Alpha?" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "DALPHA — Coming soon",
    description: "Cognitive intelligence for the crypto trenches.",
    images: ["/dalpha-social-preview.svg"],
  },
};

export default function ComingSoonPage() {
  return (
    <div className={`page-content ${styles.page}`}>
      <section className={styles.panel}>
        <span className={styles.brand}>
          <Image
            alt=""
            className={styles.brandArt}
            height={44}
            priority
            src="/dalpha-mark.svg"
            width={66}
          />
          <strong>DALPHA</strong>
        </span>
        <p className={styles.tagline}>Cognitive intelligence for the crypto trenches.</p>
        <h1 className={styles.headline}>Coming soon</h1>
      </section>
    </div>
  );
}
