import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  Database,
  MessagesSquare,
  Workflow,
  Terminal,
  FlaskConical,
  Rocket,
  Settings2,
  ChevronRight,
  PanelLeft,
  Menu,
  X,
  ArrowUpRight,
  BookOpen,
  Folder,
} from "lucide-react";
import { Brand, ThemeToggle } from "./main";
import { api, settings } from "./client";
import { projectContext, type Item, type Example } from "./project";
import { Studio, Knowledge, Playground } from "./Studio";
import { Chat } from "./Chat";
import { Lab } from "./Lab";
import { Deploy, Settings } from "./Manage";
import "./workspace.css";
import "./shell.css";
export function ProjectView({
  id,
  space,
  name,
  account,
  switcher,
  workspace,
  errorMessage,
}: {
  id: string;
  space: string;
  name: string;
  account: ReactNode;
  switcher: ReactNode;
  workspace: string;
  errorMessage: string;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [mobileView, mobileChanged] = useState(
    () => matchMedia("(max-width:960px)").matches,
  );
  useEffect(() => {
    const breakpoint = matchMedia("(max-width:960px)");
    const update = () => {
      drawer.current?.close();
      mobileChanged(breakpoint.matches);
    };
    breakpoint.addEventListener("change", update);
    return () => breakpoint.removeEventListener("change", update);
  }, []);
  const [collapsed, collapse] = useState(
    () => localStorage.getItem("qelvo.collapsed") === "yes",
  );
  const base = "/api/projects/" + id;
  const [items, set] = useState<Item[]>([]),
    [screen, selectTab] = useState(
      () => sessionStorage.getItem("view." + id) || "Knowledge",
    ),
    [loading, L] = useState(true),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [note, N] = useState(""),
    [config, setConfig] = useState(settings.config),
    [selection, selectDocs] = useState<string[] | null>(null),
    [queryVersion, query] = useState(""),
    [draft, D] = useState<Example>({
      question: "",
      expected: "",
      relevant: [],
      split: "dev",
      answerable: true,
    });
  const tab = (next: string) => {
    drawer.current?.close();
    selectTab(next);
    sessionStorage.setItem("view." + id, next);
    window.scrollTo(0, 0);
  };

  const refresh = useCallback(async () => {
    try {
      set(await api<Item[]>(base));
    } catch (e) {
      E((e as Error).message);
    } finally {
      L(false);
    }
  }, [base]);
  const pending = items.filter((i) =>
    ["running", "queued"].includes(i.state),
  ).length;
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (pending) {
      const t = setTimeout(refresh, 2400);
      return () => clearTimeout(t);
    }
  }, [pending, items, refresh]);
  async function act(f: () => Promise<unknown>, msg = "") {
    B(true);
    E("");
    N("");
    try {
      await f();
      N(msg);
    } catch (e) {
      E((e as Error).message);
    } finally {
      await refresh();
      B(false);
    }
  }
  function remove(item: Item) {
    if (
      confirm(
        item.kind === "document"
          ? "Delete this version, dependent indexes, pipelines, chats, runs and linked evaluation datasets?"
          : item.kind === "dataset"
            ? "Delete this dataset? Saved experiments retain their own copy of the questions until you delete the experiments."
            : "Permanently remove " +
              item.name +
              " and its dependent deployments and chats?",
      )
    )
      act(() => api(base + "/items/" + item.id, undefined, "DELETE"));
  }
  const pipes = items.filter(
      (i) => i.kind === "pipeline" && i.state === "ready",
    ),
    docs = items.filter((i) => i.kind === "document");
  const tabs = [
    "Knowledge",
    "Studio",
    "Chat",
    "Playground",
    "Lab",
    "Deploy",
    "Settings",
  ];
  const icons = [
    Database,
    Workflow,
    MessagesSquare,
    Terminal,
    FlaskConical,
    Rocket,
    Settings2,
  ];
  const counts = [
    docs.length,
    pipes.length,
    0,
    0,
    items.filter((i) => i.kind === "run").length,
    0,
    0,
  ];
  const navigation = (mobile: boolean) => (
    <>
      <div className="railBrand">
        <Brand />
        {mobile && (
          <button
            aria-label="Close navigation"
            onClick={() => drawer.current?.close()}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div
        className="switcherBox"
        onClick={(e) => {
          if ((e.target as Element).closest("button")) drawer.current?.close();
        }}
      >
        {switcher}
      </div>
      <nav className="railNav" aria-label="Project sections">
        {tabs.map((t, i) => {
          const Icon = icons[i];
          return (
            <button
              key={t}
              aria-label={t}
              title={t}
              aria-current={screen === t ? "page" : undefined}
              onClick={() => {
                if (t === "Playground" || t === "Chat") query("");
                tab(t);
                E("");
                N("");
              }}
            >
              <Icon size={18} />
              <span>{t}</span>
              {counts[i] > 0 && <small>{counts[i]}</small>}
            </button>
          );
        })}
      </nav>
      <div className="railFoot">
        <a href="/docs" target="_blank" rel="noreferrer" title="API reference">
          <BookOpen size={17} />
          <span>API reference</span>
          <ArrowUpRight size={14} />
        </a>
        {account}
      </div>
    </>
  );
  return (
    <projectContext.Provider
      value={{
        base,
        items,
        pipes,
        docs,
        config,
        setConfig,
        selection,
        selectDocs,
        queryVersion,
        query,
        tab,
        act,
        busy,
        remove,
        space,
        refresh,
        error,
        note,
      }}
    >
      <div className={collapsed ? "shell compact" : "shell"}>
        {!mobileView && <aside className="rail">{navigation(false)}</aside>}
        <dialog
          className="drawer"
          ref={drawer}
          aria-label="Workspace navigation"
          onClick={(e) => {
            if (e.target === e.currentTarget) drawer.current?.close();
          }}
        >
          {mobileView && <div className="rail">{navigation(true)}</div>}
        </dialog>
        <div className="desk">
          <header className="crumb">
            <button
              className="desktopToggle"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => {
                localStorage.setItem(
                  "qelvo.collapsed",
                  collapsed ? "no" : "yes",
                );
                collapse(!collapsed);
              }}
            >
              <PanelLeft size={18} />
            </button>
            <button
              className="mobileToggle"
              aria-label="Open navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={20} />
            </button>
            <Folder size={15} />
            <span>{workspace}</span>
            <ChevronRight size={14} />
            <span>{name}</span>
            <ChevronRight size={14} />
            <strong>{screen}</strong>
            <small>
              {pending
                ? pending + (pending === 1 ? " active job" : " active jobs")
                : docs.length +
                  (docs.length === 1 ? " file" : " files") +
                  " · " +
                  pipes.length +
                  " indexed"}
            </small>
            <ThemeToggle />
          </header>
          <main className="work">
            {errorMessage && <p role="alert">{errorMessage}</p>}
            <div className="row pagetitle">
              <h2>{screen}</h2>
            </div>
            <p className="subtitle">
              {
                [
                  "Upload your files, let Autopilot compare search setups, then save a pipeline and ask a question.",
                  "Choose how your pipeline splits, indexes and retrieves evidence.",
                  "Ask follow-up questions and check answers against the original passages.",
                  "Test the same question against saved pipeline versions.",
                  "Measure retrieval quality on labeled questions and optimize your pipeline.",
                  "Publish a selected version and monitor its usage.",
                  "Manage provider credentials and workspace access.",
                ][tabs.indexOf(screen)]
              }
            </p>
            {(pending > 0 || busy) && (
              <p role="status">
                {busy
                  ? "Working…"
                  : pending + " active jobs · updates automatically"}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {note && <p role="status">{note}</p>}
            {loading ? (
              <p role="status">Loading project…</p>
            ) : screen === "Knowledge" ? (
              <Knowledge />
            ) : screen === "Studio" ? (
              <Studio />
            ) : screen === "Chat" ? (
              <Chat
                key={base}
                review={(question, id) => {
                  D({
                    ...draft,
                    question,
                    expected: "",
                    relevant: id ? [id] : [],
                  });
                  tab("Lab");
                }}
              />
            ) : screen === "Playground" ? (
              <Playground
                save={(question, id) => {
                  D({ ...draft, question, relevant: id ? [id] : [] });
                  tab("Lab");
                }}
              />
            ) : screen === "Lab" ? (
              <Lab draft={draft} />
            ) : screen === "Deploy" ? (
              <Deploy />
            ) : (
              <Settings />
            )}
          </main>
        </div>
      </div>
    </projectContext.Provider>
  );
}
