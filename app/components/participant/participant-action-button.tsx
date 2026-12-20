import type { ComponentProps } from "react";

import { ActionButton } from "@/components/product-ui/product-ui";

import styles from "./participant-profile.module.css";

/**
 * The shared `ActionButton`, a pill, at the participant page's single row
 * height and padding, so "Sign out" and "Change address" line up with the
 * address and Add post fields.
 */
export function ParticipantActionButton({ className = "", ...props }: ComponentProps<typeof ActionButton>) {
  return <ActionButton {...props} className={`${styles.control} ${className}`.trim()} />;
}
