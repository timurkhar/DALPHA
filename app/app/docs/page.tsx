import Link from "next/link";
import type { Metadata } from "next";
import {
  BookOpenTextIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react/ssr";

export const metadata: Metadata = { title: "Documentation" };

const navigation = [
  {
    label: "Start here",
    items: [
      ["Overview", "#overview"],
      ["What is DALPHA?", "#what-dalpha-observes"],
      ["Using DALPHA", "#what-dalpha-produces"],
    ],
  },
  {
    label: "System",
    items: [
      ["How DALPHA works", "#system-flow"],
      ["Entities and identity", "#what-dalpha-observes"],
      ["Evidence pipeline", "#evidence-policy"],
    ],
  },
  {
    label: "Intelligence",
    items: [
      ["Hot Motion", "/hot-motion"],
      ["Social Radar", "/social-radar"],
      ["Alerts and delivery", "#documentation-scope"],
    ],
  },
  {
    label: "Platform",
    items: [
      ["Token Board", "#token-board"],
      ["Open live board", "/token-board"],
      ["Methodology boundaries", "#documentation-scope"],
    ],
  },
] as const;

const flow = [
  "Observe state",
  "Resolve entities",
  "Remember",
  "Interpret",
  "Correlate on-chain",
  "Alert",
  "Measure",
  "Reassess",
] as const;

const surfaces = [
  ["Feed and entity pages", "What was said, by whom, and with what evidence?"],
  ["Hot Motion", "Which token or ticker conversations are accelerating now?"],
  ["Social Radar", "Which people, projects and narratives are gaining attention share?"],
  ["DALPHA Brain", "How do attention, mood, facts, relationships and earlier memory change the current state?"],
  ["Participant profiles", "Who found a useful signal early, independently and repeatedly?"],
  ["Token Board", "What do bounded PF Volume rank, flow, holders and market observations show?"],
  ["Reports", "What can be interpreted from a bounded evidence pack?"],
  ["Signal outcomes", "What was known at event time, and what measurably happened afterward?"],
] as const;

export default function DocsPage() {
  return (
    <div className="docs-product-page">
      <header className="docs-product-header">
        <div>
          <span className="docs-eyebrow"><BookOpenTextIcon aria-hidden="true" size={14} /> DALPHA | Where Alpha?</span>
          <strong>Product documentation</strong>
        </div>
        <span className="docs-release">BETA · living reference</span>
      </header>

      <div className="docs-workspace">
        <aside className="docs-sidebar">
          <label className="docs-search-field">
            <MagnifyingGlassIcon aria-hidden="true" size={15} />
            <input aria-label="Search documentation" placeholder="Search documentation" type="search" />
          </label>
          <nav aria-label="Documentation">
            {navigation.map((section) => (
              <section key={section.label}>
                <small>{section.label}</small>
                {section.items.map(([label, href], itemIndex) => (
                  <Link className={itemIndex === 0 && section.label === "Start here" ? "active" : ""} href={href} key={label}>
                    {label}
                  </Link>
                ))}
              </section>
            ))}
          </nav>
        </aside>

        <main className="docs-article" id="overview">
          <header className="docs-article-header">
            <span>Documentation / DALPHA | Where Alpha?</span>
            <h1>DALPHA | Where Alpha?</h1>
            <p>Cognitive intelligence for the crypto trenches: attention, mood, narratives, reputation, memory and on-chain flow.</p>
          </header>

          <article className="docs-prose">
            <p>
              <strong>DALPHA | Where Alpha? is one product and one connected intelligence system.</strong>{" "}
              Its evidence-native AI Brain observes attention and mood, preserves public evidence,
              resolves identities, builds temporal and graph memory, discovers narratives and emerging
              meta, tracks reputation, tests social movement against project and on-chain facts and
              measures what happened next.
            </p>

            <div aria-label="DALPHA evidence cycle" className="docs-flow" id="system-flow">
              {flow.map((label, index) => (
                <div className="docs-flow-step" key={label}>
                  <small>{String(index + 1).padStart(2, "0")}</small>
                  <span>{label}</span>
                </div>
              ))}
            </div>

            <p>
              It is not a tracker wrapped around alerts. A call is one measurable event inside a wider
              changing graph of people, projects, assets, claims, confirmations, contradictions, mood,
              reputation and temporal state.
            </p>

            <h2 id="what-dalpha-observes">What the system observes</h2>
            <p>
              DALPHA centers on X/Twitter and selected Telegram evidence together with the entities
              found inside it: people, accounts, tickers, token contracts, projects and narratives.
              Market, holder, wallet and metadata services add context without replacing the original
              social evidence.
            </p>
            <p>
              The system is chain-qualified by design. Current evidence is strongest on Solana; Base,
              Ethereum and BNB Chain are supported where event-time providers return usable data.
              Exact contracts always retain their network context.
            </p>

            <h2 id="what-dalpha-produces">What DALPHA produces</h2>
            <table>
              <thead><tr><th>Surface</th><th>Question it answers</th></tr></thead>
              <tbody>
                {surfaces.map(([surface, question]) => (
                  <tr key={surface}><td>{surface}</td><td>{question}</td></tr>
                ))}
              </tbody>
            </table>

            <h2 id="token-board">How Token Board selects and ranks tokens</h2>
            <p>
              Token Board is a bounded live view of active token states, not a raw firehose or a list of
              recommended buys. DALPHA first watches a broad stream, then gives deeper attention to a
              smaller set showing meaningful activity, acceleration, market response or a material
              change. A rotating exploration sample is kept so quieter tokens are not excluded only
              because they have not already become obvious.
            </p>

            <table>
              <thead><tr><th>Board signal</th><th>How to read it</th></tr></thead>
              <tbody>
                <tr>
                  <td>Rank</td>
                  <td>A combined attention order built from current flow, holder health and available context. It is not a probability of profit or a buy signal.</td>
                </tr>
                <tr>
                  <td>Motion</td>
                  <td>Short-window acceleration compared with the token&apos;s immediately preceding activity. It shows that the pace is changing, not that the direction will continue.</td>
                </tr>
                <tr>
                  <td>Flow</td>
                  <td>Current trading activity, participation breadth and the balance between independent demand and concentrated prints.</td>
                </tr>
                <tr>
                  <td>Holders</td>
                  <td>Distribution, concentration, measured wallet quality and evidence coverage. Missing coverage stays unresolved rather than being treated as healthy.</td>
                </tr>
                <tr>
                  <td>Farm</td>
                  <td>A caution layer that combines repeated or coordinated activity, weak participant independence, holder composition and funding evidence when available.</td>
                </tr>
              </tbody>
            </table>

            <div className="docs-callout tone-method">
              <div>
                <strong>What “Hide obvious farm” does</strong>
                <p>
                  The filter hides only rows with strong, corroborated farm or quarantine evidence.
                  Tokens with partial evidence, a single warning or unresolved wallet coverage remain
                  visible. The control changes your board view; it does not delete a token, stop
                  observation or claim that every hidden token cannot move.
                </p>
              </div>
            </div>

            <p>
              Rank, Motion and Farm answer different questions. A fast token can still have weak holder
              quality, a high-ranked token can still fail, and a farm-driven token can still pump. The
              board keeps reevaluating active states as flow and evidence change, while unknown values
              remain visibly unknown.
            </p>
            <Link className="docs-live-route" href="/token-board">
              Open Token Board
            </Link>

            <div className="docs-callout tone-method" id="evidence-policy">
              <div>
                <strong>A governed learning loop</strong>
                <p>Outcomes, corrections and reviewed relationships may become versioned future memory. Canonical evidence remains immutable.</p>
              </div>
            </div>
            <div className="docs-callout">
              <div>
                <strong>Evidence before interpretation</strong>
                <p>Model output is never presented as a source fact. Posts, market observations and generated findings retain separate roles.</p>
              </div>
            </div>

            <h2 id="documentation-scope">Documentation scope</h2>
            <p>
              This guide explains the public beta, entity model and evidence boundaries. Exact prompts,
              ranking weights, private heuristics, provider credentials and operational controls remain
              internal.
            </p>
            <Link className="docs-live-route" href="/hot-motion">
              Explore live token motion
            </Link>
          </article>
        </main>

        <aside className="docs-toc">
          <small>On this page</small>
          <nav>
            <a href="#what-dalpha-observes">What the system observes</a>
            <a href="#what-dalpha-produces">What DALPHA produces</a>
            <a href="#token-board">How Token Board works</a>
            <a href="#documentation-scope">Documentation scope</a>
          </nav>
          <div className="docs-toc-note">
            <span>Documentation policy</span>
            <p>Public contracts and behavior are documented. Private ranking logic and operational controls remain internal.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
