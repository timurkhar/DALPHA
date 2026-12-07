"use client";

import { useState, type CSSProperties } from "react";

interface EntityAvatarProps {
  className: string;
  imageUrl?: string | null;
  label: string;
  seed: string;
  alt?: string;
  loading?: "eager" | "lazy";
  shape?: "circle" | "square";
}

function seedHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function highResolutionAvatarUrl(value?: string | null): string | null {
  const imageUrl = value?.trim();
  if (!imageUrl) return null;
  if (!/^https:\/\/pbs\.twimg\.com\/profile_images\//i.test(imageUrl)) return imageUrl;
  return imageUrl.replace(/_(?:mini|normal|bigger)(\.[a-z0-9]+)(?=$|\?)/i, "_400x400$1");
}

export function EntityAvatar({
  className,
  imageUrl,
  label,
  seed,
  alt = "",
  loading = "lazy",
  shape = "square",
}: EntityAvatarProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const resolvedImageUrl = highResolutionAvatarUrl(imageUrl);
  const hash = seedHash(seed.toLowerCase());
  const style = {
    "--portrait-x": `${18 + (hash % 64)}%`,
    "--portrait-y": `${18 + ((hash >>> 6) % 64)}%`,
    "--portrait-angle": `${22 + ((hash >>> 12) % 116)}deg`,
  } as CSSProperties;

  return (
    <div className={`${className} entity-portrait entity-portrait-${shape}`} style={style}>
      <span className="entity-portrait-fallback" aria-hidden="true"><b>{label}</b></span>
      {resolvedImageUrl && failedImageUrl !== resolvedImageUrl
        ? (
          <img
            alt={alt}
            decoding="async"
            fetchPriority={loading === "eager" ? "high" : "low"}
            loading={loading}
            onError={() => setFailedImageUrl(resolvedImageUrl)}
            src={resolvedImageUrl}
          />
        )
        : null}
    </div>
  );
}
