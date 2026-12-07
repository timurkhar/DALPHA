import Link from "next/link";

import {
  DESIGN_SYSTEM_REGISTRY,
  type DesignSystemEnvironment,
} from "@/lib/design-system-registry";

import styles from "./design-system-registry-panel.module.css";

export function DesignSystemRegistryPanel({ environment }: { environment: "beta" | "local" }) {
  return (
    <section aria-labelledby="design-system-registry-title" className={styles.panel}>
      <header>
        <div>
          <span>ONE DESIGN SYSTEM · ROUTE REGISTRY</span>
          <h2 id="design-system-registry-title">One system, with explicit production and lab roles</h2>
        </div>
        <p>New incompatible studies become a registered v2 route. Existing v1 pages and aliases stay available.</p>
      </header>
      <div className={styles.grid}>
        {DESIGN_SYSTEM_REGISTRY.map((entry) => {
          const enabled = entry.environments.includes(environment)
            || entry.environments.includes("operator");
          const body = <>
            <div className={styles.meta}>
              <span data-role={entry.role}>{entry.role}</span>
              <span data-status={entry.status}>{entry.status}</span>
              <span>{entry.version}</span>
              <span>{entry.dataMode}</span>
            </div>
            <strong>{entry.title}</strong>
            <p>{entry.description}</p>
            <footer>
              <code>{entry.routeLabel ?? entry.href}</code>
              <small>{environmentLabel(entry.environments)}</small>
            </footer>
          </>;

          if (!entry.href || !enabled) {
            return <article aria-disabled="true" className={styles.entry} data-enabled="false" key={entry.id}>{body}</article>;
          }
          if (entry.href.startsWith("https://")) {
            return <a className={styles.entry} data-enabled="true" href={entry.href} key={entry.id} rel="noreferrer" target="_blank">{body}</a>;
          }
          return <Link className={styles.entry} data-enabled="true" href={entry.href} key={entry.id}>{body}</Link>;
        })}
      </div>
    </section>
  );
}

function environmentLabel(environments: readonly DesignSystemEnvironment[]): string {
  return environments.map((environment) => {
    if (environment === "beta") return "beta review";
    if (environment === "operator") return "operator app";
    return "local";
  }).join(" · ");
}
