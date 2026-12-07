export const PUBLIC_SSE_CAPACITY_CONTRACT = "public_sse_capacity_v1";
export const PUBLIC_SSE_MAX_STREAMS = 200;
export const PUBLIC_SSE_RETRY_AFTER_SECONDS = 10;

type CapacityState = { active: number };
type CapacityGlobal = typeof globalThis & {
  __dalphaPublicSseCapacityV1?: CapacityState;
};

const capacityGlobal = globalThis as CapacityGlobal;
const capacityState = capacityGlobal.__dalphaPublicSseCapacityV1 ?? { active: 0 };
capacityGlobal.__dalphaPublicSseCapacityV1 = capacityState;

export type PublicSseCapacityLease = {
  release: () => void;
  wrap: (
    upstream: ReadableStream<Uint8Array>,
    downstreamSignal: AbortSignal,
  ) => ReadableStream<Uint8Array>;
};

export function acquirePublicSseCapacity(): PublicSseCapacityLease | null {
  if (capacityState.active >= PUBLIC_SSE_MAX_STREAMS) return null;
  capacityState.active += 1;

  let released = false;
  let wrapped = false;
  let removeAbortListener = () => {};
  const release = () => {
    if (released) return;
    released = true;
    removeAbortListener();
    capacityState.active = Math.max(0, capacityState.active - 1);
  };

  return {
    release,
    wrap(upstream, downstreamSignal) {
      if (wrapped) throw new Error("public SSE capacity lease already wrapped");
      wrapped = true;
      const reader = upstream.getReader();
      const abort = () => {
        void reader.cancel("downstream disconnected");
        release();
      };
      removeAbortListener = () => downstreamSignal.removeEventListener("abort", abort);
      if (downstreamSignal.aborted) abort();
      else downstreamSignal.addEventListener("abort", abort, { once: true });

      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const result = await reader.read();
            if (result.done) {
              release();
              controller.close();
              return;
            }
            controller.enqueue(result.value);
          } catch (error) {
            release();
            controller.error(error);
          }
        },
        async cancel(reason) {
          try {
            await reader.cancel(reason);
          } finally {
            release();
          }
        },
      });
    },
  };
}

export function publicSseCapacityExceededResponse(): Response {
  return Response.json(
    {
      contract: PUBLIC_SSE_CAPACITY_CONTRACT,
      status: "over_capacity",
      maxConcurrentStreams: PUBLIC_SSE_MAX_STREAMS,
      retryAfterSeconds: PUBLIC_SSE_RETRY_AFTER_SECONDS,
    },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(PUBLIC_SSE_RETRY_AFTER_SECONDS),
      },
    },
  );
}
