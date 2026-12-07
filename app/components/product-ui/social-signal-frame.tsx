import Link from "next/link";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

import { EntityAvatar } from "@/components/entity-avatar";

import styles from "./measured-signal-card.module.css";

export type SocialSignalParent = {
  availability?: "available" | "reference_only";
  author: string | null;
  displayName: string;
  eventLabel?: string | null;
  handle: string;
  imageUrl: string | null;
  sourceUrl: string | null;
  text: ReactNode | null;
};

export function SocialSignalFrame({
  children,
  parent,
  relationship = "Reply",
}: {
  children: ReactNode;
  parent?: SocialSignalParent | null;
  relationship?: "Quote" | "Reply";
}) {
  const framedChild = isValidElement<{ precedingContext?: ReactNode }>(children)
    ? cloneElement(children as ReactElement<{ precedingContext?: ReactNode }>, {
        precedingContext: parent ? (
          <SignalThreadContext parent={parent} relationship={relationship} />
        ) : undefined,
      })
    : children;

  return framedChild;
}

export function SignalThreadContext({
  parent,
  relationship,
}: {
  parent: SocialSignalParent;
  relationship: "Quote" | "Reply";
}) {
  const parentHandle = parent.handle || parent.author?.replace(/^@/, "") || "";
  const parentName = parent.displayName || parent.author || parentHandle || "Referenced account";
  const parentHref = parentHandle ? `/accounts/${encodeURIComponent(parentHandle)}` : null;
  const hasParentText = parent.text !== null && parent.text !== undefined && parent.text !== "";
  const availability = hasParentText ? "available" : "reference_only";

  return (
    <div
      className={styles.replyComposition}
      data-context-availability={availability}
      data-relationship={relationship.toLowerCase()}
      data-variant="thread-line"
    >
      <div className={styles.replyParent}>
        <div className={styles.replyParentContent}>
          <header>
            <span className={styles.replyParentLabel}>{relationship === "Quote" ? "Quoted post" : "Original post"}</span>
            {parent.sourceUrl ? (
              <a href={parent.sourceUrl} rel="noreferrer" target="_blank">Open parent</a>
            ) : null}
          </header>
          <div className={styles.replyParentIdentity}>
            {parentHref ? (
              <Link href={parentHref}>
                <ParentAvatar handle={parentHandle} imageUrl={parent.imageUrl} name={parentName} />
                <span>
                  <strong>{parent.author || `@${parentHandle}`}</strong>
                  <small>{parentName}{parent.eventLabel ? ` · ${parent.eventLabel}` : ""}</small>
                </span>
              </Link>
            ) : (
              <>
                <ParentAvatar handle={parentHandle} imageUrl={parent.imageUrl} name={parentName} />
                <span>
                  <strong>{parent.author || parentName}</strong>
                  {parent.eventLabel ? <small>{parent.eventLabel}</small> : null}
                </span>
              </>
            )}
          </div>
          {hasParentText ? (
            <p>{parent.text}</p>
          ) : (
            <p className={styles.replyParentUnavailable}>The original post text is unavailable.</p>
          )}
        </div>
      </div>
      <div aria-hidden="true" className={styles.replyRelation}>
        <span>{relationship}</span>
      </div>
    </div>
  );
}

function ParentAvatar({
  handle,
  imageUrl,
  name,
}: {
  handle: string;
  imageUrl: string | null;
  name: string;
}) {
  return (
    <EntityAvatar
      className={styles.replyParentAvatar}
      imageUrl={imageUrl}
      label={(handle || name || "P").slice(0, 2).toUpperCase()}
      seed={`social-parent:${handle || name}`}
      shape="circle"
    />
  );
}
