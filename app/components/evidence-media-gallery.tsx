"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SafeMediaImage } from "@/components/safe-media-image";

import styles from "./evidence-media-gallery.module.css";

export type EvidenceMediaItem = {
  alt?: string;
  height?: number | null;
  url: string;
  width?: number | null;
};

export function EvidenceMediaGallery({
  items,
  label = "Source media",
}: {
  items: EvidenceMediaItem[];
  label?: string;
}) {
  const media = items.filter((item) => item.url).slice(0, 12);
  const previews = media.slice(0, 4);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const active = activeIndex === null ? null : media[activeIndex];
  const isOpen = activeIndex !== null;

  const close = () => setActiveIndex(null);
  const move = (direction: number) => {
    setActiveIndex((current) => current === null
      ? null
      : (current + direction + media.length) % media.length);
  };

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "ArrowLeft" && media.length > 1) move(-1);
      if (event.key === "ArrowRight" && media.length > 1) move(1);
      if (event.key === "Tab") {
        const focusable = Array.from(lightboxRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      triggerRef.current?.focus();
    };
  }, [isOpen, media.length]);

  if (!media.length) return null;

  return (
    <>
      <div
        aria-label={`${label}: ${media.length} ${media.length === 1 ? "image" : "images"}`}
        className={styles.gallery}
        data-count={Math.min(previews.length, 4)}
        data-evidence-media-gallery="true"
        role="group"
      >
        {previews.map((item, index) => (
          <button
            aria-label={`Open image ${index + 1} of ${media.length}`}
            className={styles.tile}
            key={`${item.url}:${index}`}
            onClick={(event) => {
              triggerRef.current = event.currentTarget;
              setActiveIndex(index);
            }}
            type="button"
          >
            <SafeMediaImage
              alt={item.alt || `${label} ${index + 1}`}
              height={item.height}
              src={item.url}
              width={item.width}
            />
            {index === 3 && media.length > 4 ? <span className={styles.more}>+{media.length - 4}</span> : null}
          </button>
        ))}
      </div>

      {active && typeof document !== "undefined" ? createPortal((
        <div
          aria-label={`${label} viewer`}
          aria-modal="true"
          className={styles.lightbox}
          data-evidence-media-lightbox="true"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          ref={lightboxRef}
          role="dialog"
        >
          <header className={styles.lightboxHeader}>
            <span>{(activeIndex ?? 0) + 1} / {media.length}</span>
            <a href={active.url} rel="noreferrer" target="_blank">
              Open original
            </a>
            <button aria-label="Close media viewer" onClick={close} ref={closeButtonRef} type="button">
              <X aria-hidden="true" size={20} />
            </button>
          </header>
          <div className={styles.stage} onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}>
            {media.length > 1 ? (
              <button aria-label="Previous image" className={styles.previous} onClick={() => move(-1)} type="button">
                <ChevronLeft aria-hidden="true" size={25} />
              </button>
            ) : null}
            <SafeMediaImage
              alt={active.alt || `${label} ${(activeIndex ?? 0) + 1}`}
              height={active.height}
              key={active.url}
              src={active.url}
              width={active.width}
            />
            {media.length > 1 ? (
              <button aria-label="Next image" className={styles.next} onClick={() => move(1)} type="button">
                <ChevronRight aria-hidden="true" size={25} />
              </button>
            ) : null}
          </div>
        </div>
      ), document.body) : null}
    </>
  );
}
