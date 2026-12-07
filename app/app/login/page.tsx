import type { Metadata } from "next";
import { ProductMark } from "@/components/product-mark";

export const metadata: Metadata = {
  title: "Protected preview",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const action = `/api/auth/login?next=${encodeURIComponent(next)}`;

  return (
    <main className="login-page">
      <section aria-labelledby="protected-preview-title" className="login-panel">
        <header className="login-brand">
          <span className="login-mark"><ProductMark /></span>
          <div>
            <p>PROTECTED PREVIEW</p>
            <h1 id="protected-preview-title">DALPHA</h1>
          </div>
        </header>
        <p className="login-intro">
          This build is private while production is being verified. Sign in with the preview credentials.
        </p>
        <form action={action} className="login-form" method="post">
          <label>
            <span>Username</span>
            <input autoComplete="username" autoFocus name="username" required type="text" />
          </label>
          <label>
            <span>Password</span>
            <input autoComplete="current-password" name="password" required type="password" />
          </label>
          {params.error === "invalid" ? (
            <p className="form-error" role="alert">The username or password is incorrect.</p>
          ) : null}
          <button className="login-button" type="submit">Open protected preview</button>
        </form>
        <p className="login-footnote">Private beta · no indexing · session expires after 30 days</p>
      </section>
    </main>
  );
}

function safeNextPath(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
