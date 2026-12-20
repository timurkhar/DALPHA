export const PUBLIC_AUXILIARY_FETCH_TIMEOUT_MS = 1_500;

export async function fetchPublicAuxiliary(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = PUBLIC_AUXILIARY_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const parentSignal = init.signal;
  const abortFromParent = () => controller.abort();
  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  }
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timeout);
    parentSignal?.removeEventListener("abort", abortFromParent);
  }
}
