import { useState, type ReactNode } from "react";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { api } from "./client";
import { activeDocs } from "./Builder";
import {
  matchesStudy,
  title,
  useProject,
  type Item,
  type Trial,
} from "./project";

function SaveResult({ run, best }: { run: Item; best: Trial }) {
  const { items, act, base, busy, query, tab, setConfig, selectDocs } =
    useProject();
  const [name, rename] = useState("Team search");
  const key = "pipeline." + run.id;
  const [saved, setSaved] = useState(() => sessionStorage.getItem(key));
  const pipe = items.find((p) => p.kind === "pipeline" && p.id === saved);
  const [detail, show] = useState<Item>();
  const sources = run.data.sources || [];
  return (
    <>
      <h4>
        <span>3</span>{" "}
        {pipe?.state === "ready" ? "Ask your documents" : "Save your pipeline"}
      </h4>
      {pipe?.state === "ready" ? (
        <div className="row controls">
          <strong>{title(pipe)}</strong>
          <button
            className="primary"
            onClick={() => {
              query(pipe.id);
              tab("Chat");
            }}
          >
            Ask a question <ArrowRight size={16} />
          </button>
          <button
            onClick={() => {
              query(pipe.id);
              tab("Playground");
            }}
          >
            Compare versions
          </button>
        </div>
      ) : pipe && ["running", "queued"].includes(pipe.state) ? (
        <p role="status">Preparing {title(pipe)} for questions…</p>
      ) : (
        <>
          {pipe && (
            <p role="alert">
              {pipe.error || "Indexing stopped. You can try saving again."}
            </p>
          )}
          <form
            className="row controls"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                const id = await api(base + "/pipelines", {
                  name: name.trim(),
                  config: best.config,
                  documents: run.data.documents,
                });
                setSaved(id);
                sessionStorage.setItem(key, id);
              });
            }}
          >
            <input
              aria-label="Pipeline name"
              placeholder="Pipeline name"
              maxLength={80}
              value={name}
              onChange={(e) => rename(e.target.value)}
              required
            />
            <button className="primary" disabled={busy || !name.trim()}>
              Save recommended pipeline
            </button>
          </form>
          <small>Answers quote your files. Nothing is published.</small>
        </>
      )}
      <div className="row controls">
        <button
          onClick={() => {
            setConfig(best.config);
            selectDocs(run.data.documents);
            tab("Studio");
          }}
        >
          Review in Studio <ArrowRight size={15} />
        </button>
        <button onClick={() => tab("Lab")}>Report</button>
      </div>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open && !detail)
            act(async () => show(await api<Item>(base + "/items/" + run.id)));
        }}
      >
        <summary>Why this result?</summary>
        <p>
          We picked trial {Number(run.data.best) + 1} for its{" "}
          {run.data.settings.objective === "mrr" ? "ranking" : "coverage"}{" "}
          within the time limit. Faster searches break ties. The passage size is{" "}
          {best.config.size} tokens with {best.config.overlap} overlapping
          tokens.
        </p>
        {run.data.events.map((msg, i) => (
          <p key={i}>{msg}</p>
        ))}
        {detail?.data.dataset?.map((ex, i) => (
          <div className="excerpt" key={i}>
            <p>
              <small>
                {sources.find((s) => s.id === ex.relevant[0])?.name}
              </small>
              <br />
              <strong>{ex.question}</strong>
              <br />
              {ex.evidence}
            </p>
          </div>
        ))}
      </details>
    </>
  );
}

export function GuidedBuilder({ children }: { children: ReactNode }) {
  const { base, docs, items, busy, act } = useProject();
  const key = "guide." + base;
  const [selection, select] = useState<string[] | null>(
    () => sessionStorage.getItem(key)?.split(",").filter(Boolean) ?? null,
  );
  const [objective, goal] = useState(() =>
    sessionStorage.getItem(key + ".goal") === "recall" ? "recall" : "mrr",
  );
  const ready = docs.filter((d) => d.state === "ready");
  const waiting = docs.some((d) => ["queued", "running"].includes(d.state));
  const selected = activeDocs(docs, selection);
  const ids = selected.map((d) => d.id);
  const missing = selection && ids.length !== selection.length;
  const run = missing
    ? undefined
    : items.find(
        (row) =>
          matchesStudy(row, ids) && row.data.settings.objective === objective,
      );
  const active = run && ["queued", "running"].includes(run.state);
  const trials = run?.data.trials || [];
  const best =
    run?.state === "ready" && run.data.best != null
      ? trials[run.data.best]
      : null;
  const checks = Object.values(best?.checks || {});
  const found = checks.reduce((n, c) => n + c.found, 0);
  function update(next: string[] | null) {
    select(next);
    if (next === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, next.join(","));
  }
  return (
    <div className="studyGrid">
      <div className="abstract">
        {children}{" "}
        {!!trials.length && (
          <section className="trialResults">
            <h3>Trial comparison</h3>
            <div className="trial trialHead">
              <span>#</span>
              <span>Search setup</span>
              <span>{objective === "mrr" ? "MRR" : "Recall"}</span>
              <span>P95</span>
            </div>
            {trials.map((t, i) => (
              <div className={"trial " + (t === best ? "winner" : "")} key={i}>
                <span>{i + 1}</span>
                <span>
                  {t.config.model} · {t.config.retrieval} · K{t.config.k}
                </span>
                <span>{t.metrics[objective].toFixed(3)}</span>
                <span>{t.metrics.p95.toFixed(1)} ms</span>
                {t === best && <Check aria-label="Selected trial" size={15} />}
              </div>
            ))}
            <small>
              {objective === "mrr"
                ? "MRR scores how high the passage ranks."
                : "Recall measures how often the passage was found."}{" "}
              K is the result limit. P95 is the time within which 95% of
              searches finished.
            </small>
          </section>
        )}
      </div>
      <div className="autopilot">
        <div className="row">
          <Sparkles size={19} />
          <strong>Autopilot</strong>
          <span className="spacer" />
          <small>No API key needed</small>
        </div>
        <h4>
          <span>1</span> Choose files <small>{ids.length} selected</small>
        </h4>
        <div className="guideFiles">
          {ready.map((d) => {
            const check = best?.checks?.[d.id];
            return (
              <label className="check" key={d.id}>
                <input
                  type="checkbox"
                  disabled={active || busy}
                  checked={ids.includes(d.id)}
                  onChange={(e) =>
                    update([
                      ...selected
                        .filter((s) => s.name !== d.name)
                        .map((s) => s.id),
                      ...(e.target.checked ? [d.id] : []),
                    ])
                  }
                />
                <span>{title(d)}</span>
                {check && (
                  <small
                    className={check.found < check.tested ? "partial" : ""}
                  >
                    {check.found}/{check.tested} found
                  </small>
                )}
              </label>
            );
          })}
        </div>
        {ready.length > 1 && (
          <div className="fileActions">
            <button disabled={active || busy} onClick={() => update(null)}>
              Use latest versions
            </button>
            <button disabled={active || busy} onClick={() => update([])}>
              Clear selection
            </button>
          </div>
        )}
        {waiting && (
          <p role="status">Waiting for files to finish processing…</p>
        )}
        {docs.some((d) => d.state === "failed") && (
          <p role="alert">
            Failed uploads are excluded. Check the file list below.
          </p>
        )}
        {missing && (
          <p role="alert">
            A file was removed.{" "}
            <button onClick={() => update(null)}>Refresh selection</button>
          </p>
        )}
        {ids.length > 20 && (
          <p role="alert">Choose up to 20 files, one version per file.</p>
        )}
        <h4>
          <span>2</span> Choose a search goal
        </h4>
        <div className="guideGoals" role="group" aria-label="Search goal">
          {(["mrr", "recall"] as const).map((g) => (
            <button
              key={g}
              aria-pressed={objective === g}
              disabled={active || busy}
              onClick={() => {
                goal(g);
                sessionStorage.setItem(key + ".goal", g);
              }}
            >
              {g === "mrr" ? "Best match first" : "Wider coverage"}
            </button>
          ))}
        </div>
        <p>
          {objective === "mrr"
            ? "Rank the right passage as high as possible."
            : "Find the right passage anywhere in the results."}{" "}
          {!run &&
            "Autopilot tries up to four setups using examples from every selected file."}
        </p>
        {run && (
          <>
            <div className="runprogress">
              <small>
                {trials.length} of {run.data.settings.trials} trials ·{" "}
                {run.data.probes} sample searches per trial
              </small>
              {active && (
                <progress
                  aria-label="Trial progress"
                  max={run.data.settings.trials}
                  value={trials.length}
                />
              )}
            </div>
            {active && (
              <p role="status">
                {run.state === "queued"
                  ? "Queued for analysis…"
                  : "Testing the next configuration…"}
              </p>
            )}
            {run.error && <p role="alert">{run.error}</p>}
            {run.data.stop && trials.length < run.data.settings.trials && (
              <p>{run.data.stop}</p>
            )}
            {best && checks.length > 0 && (
              <div
                className={
                  "guideScore" +
                  (found !== run.data.probes ? " partialScore" : "")
                }
                role="status"
              >
                <strong>
                  Found the target passage in {found} of {run.data.probes}{" "}
                  sample searches
                </strong>
                <small>
                  {found !== run.data.probes
                    ? "Check the counts beside each file for missed passages."
                    : "Examples use words from your files."}{" "}
                  Try your own questions before sharing.
                </small>
              </div>
            )}
            {best && <SaveResult key={run.id} run={run} best={best} />}
            {!best && run.state === "ready" && (
              <p>No setup met the latency limit. Review the trials in Lab.</p>
            )}
          </>
        )}
        {active ? (
          <button
            disabled={busy}
            onClick={() => act(() => api(base + "/cancel/" + run.id, {}))}
          >
            Cancel study
          </button>
        ) : (
          !best && (
            <button
              className="primary"
              disabled={
                busy || waiting || !!missing || !ids.length || ids.length > 20
              }
              onClick={() =>
                act(() =>
                  api(base + "/recommend", { documents: ids, objective }),
                )
              }
            >
              Find a pipeline <ArrowRight size={15} />
            </button>
          )
        )}
      </div>
    </div>
  );
}
