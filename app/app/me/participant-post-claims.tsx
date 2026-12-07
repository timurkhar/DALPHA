"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { AddPostField, SubmittedPostList } from "@/components/participant/add-post-field";
import { isPostUrlShapeValid, type PostClaim, type PostClaimSubmitResult } from "@/lib/participant-contract";

import { submitPostClaim } from "./actions";

export function ParticipantPostClaims({ initialClaims }: { initialClaims: PostClaim[] }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<PostClaimSubmitResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [newClaim, setNewClaim] = useState<PostClaim | null>(null);
  const pending = useRef<{ url: string; requestId: string } | null>(null);

  async function submit() {
    const nextUrl = url.trim();
    if (!isPostUrlShapeValid(nextUrl)) {
      setResult({ status: "post_url_invalid" });
      return;
    }
    if (pending.current?.url !== nextUrl) pending.current = { url: nextUrl, requestId: crypto.randomUUID() };
    setLoading(true);
    setResult(null);
    try {
      const response = await submitPostClaim({ url: nextUrl, requestId: pending.current.requestId });
      setResult(response);
      if ("claim" in response) {
        setNewClaim(response.claim);
        // A settled request can be submitted again as a new request, while a
        // still-running one retains its idempotency key for a later retry.
        if (response.claim.status !== "received") pending.current = null;
        router.refresh();
      } else if (response.status === "post_reload_required") {
        pending.current = null;
      }
    } catch {
      setResult({ status: "post_submission_unavailable" });
    } finally {
      setLoading(false);
    }
  }

  const claims = newClaim && !initialClaims.some((claim) => claim.requestId === newClaim.requestId)
    ? [newClaim, ...initialClaims].slice(0, 20) : initialClaims;

  return (
    <section aria-label="Add your post">
      <AddPostField
        loading={loading}
        onChange={(value) => { setUrl(value); setResult(null); }}
        onSubmit={() => void submit()}
        result={result}
        value={url}
      />
      <SubmittedPostList claims={claims} />
    </section>
  );
}
