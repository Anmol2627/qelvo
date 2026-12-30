import { useCallback, useEffect, useState } from "react";
import {
  Database,
  Workflow,
  Terminal,
  FlaskConical,
  Rocket,
  Settings2,
} from "lucide-react";
import { api, settings } from "./client";
import { projectContext, type Item, type Example } from "./project";
import { Studio, Knowledge, Playground } from "./Studio";
import { Lab } from "./Lab";
import { Deploy, Settings } from "./Manage";
import "./workspace.css";
export function ProjectView({
  id,
  space,
  name,
}: {
  id: string;
  space: string;
  name: string;
}) {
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
          ? "Delete this version, dependent indexes, pipelines, runs and linked evaluation datasets?"
          : item.kind === "dataset"
            ? "Delete this dataset? Saved experiments retain their own copy of the questions until you delete the experiments."
            : "Permanently remove " +
              item.name +
              " and its dependent deployments?",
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
    "Playground",
    "Lab",
    "Deploy",
    "Settings",
  ];
  const icons = [Database, Workflow, Terminal, FlaskConical, Rocket, Settings2];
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
      }}
    >
      <div className="work">
        <div className="row tabs">
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                aria-current={screen === t ? "page" : undefined}
                className={screen === t ? "active" : ""}
                onClick={() => {
                  if (t === "Playground") query("");
                  tab(t);
                  E("");
                  N("");
                }}
              >
                <Icon size={16} />
                {t}
              </button>
            );
          })}
        </div>
        <div className="row pagetitle">
          <h2>{screen}</h2>
          <span className="spacer" />
          <small>
            {docs.length} {docs.length === 1 ? "file" : "files"} ·{" "}
            {pipes.length} indexed
          </small>
        </div>
        <p className="subtitle">
          {
            [
              "Add source documents to " +
                name +
                " and verify the extracted text.",
              "Choose how your pipeline splits, indexes and retrieves evidence.",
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
      </div>
    </projectContext.Provider>
  );
}
