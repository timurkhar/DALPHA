import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

/* The public route allowlist in proxy.ts rewrites every non-public address
   here instead of answering with an empty body. Calling notFound() renders the
   designed boundary page inside the normal shell and keeps the 404 status,
   without letting the request reach the route it asked for. */
export default function RouteUnavailablePage(): never {
  notFound();
}
