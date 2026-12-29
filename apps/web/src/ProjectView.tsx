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
    [screen, tab] = useState("Knowledge"),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [note, N] = useState(""),
    [config, setConfig] = useState(settings.config),
    [draft, D] = useState<Example>({
      question: "",
      expected: "",
      relevant: [],
      split: "dev",
      answerable: true,
    });
  const refresh = useCallback(async () => {
    try {
      set(await api<Item[]>(base));
    } catch (e) {
      E((e as Error).message);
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
      B(false);
      refresh();
    }
  }
  function remove(item: Item) {
    if (
      confirm(
        item.kind === "document"
          ? "Delete this version, dependent indexes, pipelines, runs and linked evaluation datasets?"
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
                className={screen === t ? "active" : ""}
                onClick={() => {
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
        <div className="row">
          <h2>{screen}</h2>
          <span className="spacer" />
          <small>
            {name} · {docs.length} {docs.length === 1 ? "file" : "files"} ·{" "}
            {pipes.length} indexed
          </small>
        </div>
        {(pending > 0 || busy) && (
          <p role="status">
            {busy
              ? "Working…"
              : pending + " active jobs · updates automatically"}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {note && <p role="status">{note}</p>}
        {screen === "Knowledge" ? (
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
