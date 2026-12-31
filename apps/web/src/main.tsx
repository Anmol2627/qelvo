import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Play,
  Workflow,
  Terminal,
  Files,
  Search,
  Check,
  ChevronRight,
  Menu,
  X,
  Activity,
  SlidersHorizontal,
  Sun,
  Moon,
  Layers3,
  Code2,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/instrument-serif/400-italic.css";

import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { api, settings, supa, type Result } from "./client";
import { Stack } from "./Stack";
import Workspace from "./Workspace";
import { Landscape } from "./Landscape";
import "./night.css";
import "./light.css";
export function ThemeToggle() {
  const [light, setLight] = useState(
    document.documentElement.dataset.theme === "light",
  );
  const label = light ? "Switch to dark theme" : "Switch to light theme";
  return (
    <button
      type="button"
      className="themeButton"
      aria-label={label}
      title={label}
      onClick={() => {
        const value = light ? "dark" : "light";
        document.documentElement.dataset.theme = value;
        setLight(!light);
        try {
          localStorage.setItem("qelvo.theme", value);
        } catch {
          /* Session-only theme when storage is blocked. */
        }
      }}
    >
      {light ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}
export function Brand() {
  return (
    <a className="brand" href="#home" aria-label="Qelvo home">
      <img src="/q.svg" width="36" alt="Q" />
      <span>elvo</span>
    </a>
  );
}
export function Select({
  value,
  options,
  set,
  label,
}: {
  value: string;
  options: string[];
  set: (s: string) => void;
  label: string;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
function Demo() {
  const [query, set] = useState("What is the return policy?");
  const [model, M] = useState("MiniLM"),
    [retrieval, R] = useState("hybrid");
  const [result, show] = useState<Result>(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [tab, T] = useState("Answer");
  async function run(q = query) {
    B(true);
    E("");
    show(undefined);
    try {
      show(
        await api<Result>("/api/demo", {
          query: q,
          config: { model, retrieval },
        }),
      );
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  return (
    <section id="demo" className="demo">
      <div className="demobar row">
        <span className="row">
          <Terminal size={19} />
          Retrieval playground
        </span>
        <small className="live">
          <i /> Live demo
        </small>
        <span className="spacer" />
        <span className="muted row">
          <Files size={16} /> Sample knowledge base{" "}
          <span className="count">6 docs</span>
        </span>
      </div>
      <div className="demobody">
        <aside>
          <h4>
            <SlidersHorizontal size={16} /> Configuration
          </h4>
          <Select
            label="Embedding model"
            value={model}
            options={["MiniLM", "BGE"]}
            set={(v) => {
              M(v);
              show(undefined);
            }}
          />
          <Select
            label="Retrieval method"
            value={retrieval}
            options={["hybrid", "dense", "BM25", "RRF", "MMR"]}
            set={(v) => {
              R(v);
              show(undefined);
            }}
          />
          <small>Local models · Top 3 sources</small>
        </aside>
        <div className="console">
          <form
            className="search row"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <Search size={20} />
            <input
              aria-label="Demo question"
              required
              maxLength={300}
              value={query}
              onChange={(e) => set(e.target.value)}
            />
            <button className="primary" disabled={busy}>
              {busy ? "Running…" : "Run query"} <ArrowRight size={16} />
            </button>
          </form>
          <div className="row suggestions">
            Try{" "}
            {[
              "How long does shipping take?",
              "What does the warranty cover?",
            ].map((q) => (
              <button
                disabled={busy}
                key={q}
                onClick={() => {
                  set(q);
                  run(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
          {error && <p role="alert">{error}</p>}
          {result ? (
            <div>
              <div className="row tabs">
                {["Answer", "Sources", "Trace"].map((t) => (
                  <button
                    className={t === tab ? "active" : ""}
                    key={t}
                    onClick={() => T(t)}
                  >
                    {t}
                  </button>
                ))}
                <small className="spacer" />
                <small>{result.latency_ms.toFixed(1)} ms</small>
              </div>
              {tab === "Answer" ? (
                <>
                  <p>{result.answer}</p>
                  <small>Extractive answer · {result.sources[0]?.name}</small>
                </>
              ) : tab === "Sources" ? (
                result.sources.map((s) => (
                  <p key={s.name}>
                    <b>
                      {s.name} · {s.score.toFixed(3)}
                    </b>
                    <br />
                    {s.text}
                  </p>
                ))
              ) : (
                <pre>{JSON.stringify(result.trace, null, 2)}</pre>
              )}
            </div>
          ) : (
            <p className="tip" aria-live="polite">
              {busy
                ? "Searching six sample documents…"
                : "Run a question to inspect the answer, source passages and ranking trace."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
function Home({ signedIn }: { signedIn: boolean }) {
  const [open, O] = useState(false);
  const start = settings.demoOnly
    ? "https://github.com/Anmol2627/qelvo#run-locally"
    : signedIn
      ? "#workspace"
      : "#signup";
  const action = settings.demoOnly
    ? "Run locally"
    : signedIn
      ? "Workspace"
      : "Get started";
  return (
    <div className="landing" id="home">
      <header>
        <div className="wrap row">
          <Brand />
          <nav className={open ? "open" : ""} onClick={() => O(false)}>
            <a href="#workflow">How it works</a>
            <a href="#demo">Playground</a>
            <a href="#guide">Docs</a>
            <a href="/docs" target="_blank" rel="noreferrer">
              API <ArrowUpRight size={14} />
            </a>
            {open && !signedIn && !settings.demoOnly && (
              <a href="#login">Sign in</a>
            )}
          </nav>
          <span className="spacer" />
          <ThemeToggle />
          {!signedIn && !settings.demoOnly && (
            <a className="signin" href="#login">
              Sign in
            </a>
          )}
          <a className="btn black" href={start}>
            {action} <ArrowRight size={16} />
          </a>
          <button
            aria-label="Toggle navigation"
            className="mobile"
            onClick={() => O(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main className="wrap">
        <section className="hero">
          <Landscape />
          <div className="intro">
            <div className="eyebrow">
              <span className="signal">
                <i />
                <i />
                <i />
                <i />
              </span>{" "}
              {settings.demoOnly
                ? "Public preview · Sample files"
                : "Retrieval engineering"}
            </div>
            <h1>
              Build better
              <br />
              <em>retrieval.</em>
            </h1>
            <p>
              Turn documents into a working RAG pipeline. Test which settings
              find the right evidence, then export the code.
            </p>
            <div className="actions">
              <a
                className="btn primary"
                href={settings.demoOnly ? "#demo" : start}
              >
                {settings.demoOnly
                  ? "Try the demo"
                  : signedIn
                    ? "Open workspace"
                    : "Start building"}{" "}
                <ArrowRight size={18} />
              </a>
              <a className="btn" href={settings.demoOnly ? start : "#demo"}>
                {settings.demoOnly ? (
                  "Get the full app"
                ) : (
                  <>
                    <Play size={15} fill="currentColor" />
                    Explore demo
                  </>
                )}
              </a>
            </div>
          </div>
          <div className="art">
            <Stack />
          </div>
        </section>
        <Demo />
        <section className="info" id="workflow">
          <div className="eyebrow">
            <Workflow size={16} /> Workflow
          </div>
          <h2>
            From a file to a <em>working pipeline.</em>
          </h2>
          <div className="columns">
            {[
              [
                Layers3,
                "Build a pipeline",
                "Inspect your extracted text and compare how different chunk boundaries change the evidence.",
              ],
              [
                Activity,
                "Measure retrieval",
                "Label questions with relevant sources. Run trials yourself or let Autopilot search within your limits.",
              ],
              [
                Code2,
                "Ship a version",
                "Export a runnable Python project or publish a private endpoint with its own key.",
              ],
            ].map(([Icon, title, desc], index) => {
              const Glyph = Icon as typeof Activity;
              return (
                <article key={String(title)}>
                  <div className="row">
                    <Glyph />
                    <span className="spacer" />
                    <small>0{index + 1}</small>
                  </div>
                  <h3>{String(title)}</h3>
                  <p>{String(desc)}</p>
                </article>
              );
            })}
          </div>
        </section>
        <section className="info" id="guide">
          <h2>Quick start</h2>
          {[
            [
              "How do I build my first pipeline?",
              "Create a workspace and project. Upload files in Knowledge and choose Find a pipeline. Save the recommendation, then choose Ask a question to see an answer with its sources.",
            ],
            [
              "Do I need an API key?",
              "MiniLM and BGE run on the Qelvo server. Extractive answers quote matching passages. For generated answers, connect a provider and select a model in Studio. The provider will receive your question and selected context.",
            ],
            [
              "How do I compare experiments?",
              "Save labeled questions in Lab. Choose the versions you want to compare and start a manual run. Autopilot searches from a selected version. Test questions are reserved for the final evaluation.",
            ],
            [
              "How do I query a private deployment?",
              "Use the Deploy tab to publish a saved version. Copy the key at creation and send it as a bearer token with your POST request.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronRight size={22} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
          <a className="btn" href="/docs">
            API reference <ArrowUpRight size={16} />
          </a>
        </section>
        <footer className="row">
          <Brand />
          <span className="spacer" />
          <a href="#demo">Playground</a>
          <a href={start}>{action}</a>
        </footer>
      </main>
    </div>
  );
}
function Auth({ mode }: { mode: string }) {
  const [error, E] = useState(""),
    [note, N] = useState(""),
    [busy, B] = useState(false);
  const signup = mode === "signup",
    reset = mode === "reset",
    change = mode === "change";
  const title = signup
    ? "Create account"
    : reset
      ? "Reset password"
      : change
        ? "Save new password"
        : "Sign in";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    B(true);
    E("");
    N("");
    const data = new FormData(e.currentTarget),
      email = String(data.get("email")),
      password = String(data.get("password"));
    try {
      if (supa) {
        const result = reset
          ? await supa.auth.resetPasswordForEmail(email, {
              redirectTo: location.origin,
            })
          : change
            ? await supa.auth.updateUser({ password })
            : signup
              ? await supa.auth.signUp({
                  email,
                  password,
                  options: { emailRedirectTo: location.origin },
                })
              : await supa.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        if (reset || (signup && !(await supa.auth.getSession()).data.session)) {
          N("Check your email for a confirmation link.");
          return;
        }
      } else await api("/api/session", { email, password, register: signup });
      location.hash = "workspace";
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  return (
    <div className="auth">
      <ThemeToggle />
      <Brand />
      <form onSubmit={submit} className="panel">
        <h2>{title}</h2>
        <small>
          {signup
            ? "Set up a private workspace for your retrieval experiments."
            : reset
              ? "We will email you a secure recovery link."
              : change
                ? "Choose a new password for your account."
                : "Continue to your engineering workspace."}
        </small>
        {!change && (
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
        )}
        {!reset && (
          <label>
            Password
            <input
              type="password"
              name="password"
              placeholder="At least 10 characters"
              minLength={signup || change ? 10 : 1}
              required
              autoComplete={
                signup || change ? "new-password" : "current-password"
              }
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {note && (
          <p>
            <Check size={16} /> {note}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Please wait…" : title}
          <ArrowRight size={17} />
        </button>
        {supa && settings.google && (
          <button
            type="button"
            onClick={() => supa?.auth.signInWithOAuth({ provider: "google" })}
          >
            Continue with Google
          </button>
        )}
        <a href={signup || reset ? "#login" : "#signup"}>
          {signup || reset ? "Back to sign in" : "Create an account"}
        </a>
        {supa && !signup && !reset && !change && (
          <a href="#reset">Forgot password?</a>
        )}
      </form>
    </div>
  );
}
function App() {
  const [signedIn, signed] = useState(false);
  const [mode, page] = useState(location.hash.slice(1));
  useEffect(() => {
    const update = () => {
      const section = location.hash.slice(1);
      page(section);
      requestAnimationFrame(() => {
        if (["guide", "demo", "workflow"].includes(section))
          document.getElementById(section)?.scrollIntoView();
        else window.scrollTo({ top: 0, behavior: "instant" });
      });
    };
    window.addEventListener("hashchange", update);
    const sub = supa?.auth.onAuthStateChange((event, session) => {
      signed(!!session);
      if (event === "PASSWORD_RECOVERY") location.hash = "change";
      else if (
        session &&
        ["SIGNED_IN", "INITIAL_SESSION"].includes(event) &&
        !location.hash
      )
        location.hash = "workspace";
    });
    return () => {
      window.removeEventListener("hashchange", update);
      sub?.data.subscription.unsubscribe();
    };
  }, []);
  if (settings.demoOnly) return <Home signedIn={false} />;
  if (["login", "signup", "reset", "change"].includes(mode))
    return <Auth key={mode} mode={mode} />;
  if (mode === "workspace") return <Workspace />;
  return <Home signedIn={signedIn} />;
}
class AppBoundary extends React.Component<{ children: React.ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth">
        <Brand />
        <div className="panel">
          <h3>Unable to display this page</h3>
          <p>Reload Qelvo to reopen your saved work.</p>
          <button onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <AppBoundary>
    <App />
  </AppBoundary>,
);
