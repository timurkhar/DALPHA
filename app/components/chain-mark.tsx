import Image from "next/image";

import { chainBadgeLabel, chainDisplayName, chainMarkLightSrc, chainMarkSrc } from "@/lib/chain-identity";

import styles from "./chain-mark.module.css";

/* The network logo next to a token. A chain with no art renders nothing here
   and keeps its text badge, so an unconfirmed network never borrows another
   chain's mark. */
export function ChainMark({ chainRef, size = 14 }: { chainRef: string; size?: number }) {
  const src = chainMarkSrc(chainRef);
  if (!src) return null;
  const lightSrc = chainMarkLightSrc(chainRef);
  const box = { width: size, height: size };
  if (!lightSrc) {
    return <Image alt="" className={styles.mark} height={size} src={src} style={box} width={size} />;
  }
  // Monochrome mark: ship both variants and let the theme pick, the same way
  // the explorer brand marks do.
  return (
    <>
      <Image alt="" className={`${styles.mark} ${styles.darkOnly}`} height={size} src={src} style={box} width={size} />
      <Image alt="" className={`${styles.mark} ${styles.lightOnly}`} height={size} src={lightSrc} style={box} width={size} />
    </>
  );
}

/* Logo plus label, for surfaces that name the chain in words. */
export function ChainIdentityTag({
  chainRef,
  size = 14,
  variant = "name",
}: {
  chainRef: string;
  size?: number;
  variant?: "name" | "badge";
}) {
  const label = variant === "badge" ? chainBadgeLabel(chainRef) : chainDisplayName(chainRef);
  return (
    <span className={styles.tag} title={chainDisplayName(chainRef)}>
      <ChainMark chainRef={chainRef} size={size} />
      {label}
    </span>
  );
}
