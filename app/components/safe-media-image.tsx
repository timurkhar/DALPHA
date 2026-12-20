"use client";

import { useState } from "react";

export function SafeMediaImage({
  alt,
  height,
  src,
  width,
}: {
  alt: string;
  height?: number | null;
  src: string;
  width?: number | null;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="token-media-unavailable">
        <strong>Preview unavailable</strong>
        <small>Open the original media</small>
      </span>
    );
  }

  return (
    <img
      alt={alt}
      decoding="async"
      fetchPriority="low"
      height={height ?? undefined}
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
      width={width ?? undefined}
    />
  );
}
