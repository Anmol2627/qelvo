import { useState } from "react";
import {
  ArrowRight,
  FileText,
  Sparkles,
  ScanLine,
  Check,
  FlaskConical,
} from "lucide-react";
import { useProject, type Item, title } from "./project";
import { api } from "./client";
import "./study.css";

export function DocumentStudy() {
  const { docs, items, base, act, busy, setConfig, selectDocs, tab } =
    useProject();
  const [id, pick] = useState("");
  const [details, show] = useState<Item>();
  const ready = docs.filter((d) => d.state === "ready");
  const doc = ready.find((d) => d.id === id) || ready[0];
  if (!doc) return null;
  const profile = doc.data.profile;
  const overview = doc.data.overview;
  const run = items.find(
    (item) => item.kind === "run" && item.data.recommendation === doc.id,
  );
  const trials = run?.data.trials || [];
  const winner = run?.data.best;
  const best = winner != null ? trials[winner] : null;
  const active = run && ["queued", "running"].includes(run.state);
  return (
    <section className="study panel">
      <div className="row studyHead">
        <div className="row">
          <ScanLine size={18} />
          <h3>Document overview</h3>
        </div>
        <span className="spacer" />
        <select
          value={doc.id}
          aria-label="Document overview source"
          onChange={(e) => pick(e.target.value)}
        >
          {ready.map((d) => (
            <option key={d.id} value={d.id}>
              {title(d)}
            </option>
          ))}
        </select>
      </div>
      <div className="studyGrid">
        <div className="abstract">
          <span className="microtitle">
            <FileText size={13} /> Key excerpts
          </span>
          {overview?.excerpts.slice(0, 3).map((excerpt, i) => (
            <div className="excerpt" key={i}>
              <p>
                {excerpt.heading && <strong>{excerpt.heading} · </strong>}
                {excerpt.text}
              </p>
              <small>p. {excerpt.page}</small>
            </div>
          ))}
          <div className="topics">
            {overview?.topics.map((word) => (
              <span key={word}>{word}</span>
            ))}
          </div>
          <small>
            {profile.pages} {profile.pages === 1 ? "page" : "pages"} ·{" "}
            {profile.sections} {profile.sections === 1 ? "section" : "sections"}{" "}
            · {Number(profile.tokens).toLocaleString()} tokens ·{" "}
            {String(profile.language).toUpperCase()}
          </small>
          {doc.data.quality?.length ? (
            <p className="qualityHint">{doc.data.quality[0]}</p>
          ) : null}
        </div>
        <div className="autopilot">
          <div className="row">
            <Sparkles size={18} />
            <strong>Autopilot</strong>
            <span className="spacer" />
            <small>Local CPU</small>
          </div>
          {!run ? (
            <>
              <h4>Which pipeline fits this file?</h4>
              <p>
                Compare up to four configurations using sample searches drawn
                from this document. No API key needed.
              </p>
            </>
          ) : (
            <>
              <div className="runprogress">
                <small>
                  {trials.length} of {run.data.settings.trials} trials ·{" "}
                  {run.data.probes} synthetic
                  {run.data.probes === 1 ? " search" : " searches"} per trial
                </small>
                <progress
                  aria-label="Trial progress"
                  max={run.data.settings.trials}
                  value={trials.length}
                />
              </div>
              {!!trials.length && (
                <div className="trial trialHead">
                  <span>#</span>
                  <span>Search configuration</span>
                  <span>MRR</span>
                  <span>P95</span>
                </div>
              )}
              {trials.map((t, i) => (
                <div
                  className={
                    "trial " + (i === winner && !active ? "winner" : "")
                  }
                  key={i}
                >
                  <span>{i + 1}</span>
                  <span>
                    {t.config.model} · {t.config.retrieval} · K{t.config.k}
                  </span>
                  <span>{t.metrics.mrr.toFixed(3)}</span>
                  <span>{t.metrics.p95.toFixed(1)} ms</span>
                  {i === winner && run.state === "ready" ? (
                    <Check aria-label="Selected trial" size={15} />
                  ) : (
                    <span />
                  )}
                </div>
              ))}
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
              {best && run.state === "ready" && (
                <>
                  <p>
                    <b>Trial {Number(winner) + 1}</b> · {best.config.chunk}{" "}
                    chunks of {best.config.size} tokens with{" "}
                    {best.config.overlap} overlap.{" "}
                    {trials.filter((t) => t.metrics.mrr === best.metrics.mrr)
                      .length > 1
                      ? "Tied on retrieval score. Selected for lower P95 latency."
                      : "Highest mean reciprocal rank within the latency limit."}
                  </p>
                  <small>
                    MRR measures where the target passage ranked. These
                    document-derived checks can favor literal matches. Verify
                    with your own questions.
                  </small>
                  <div className="row controls">
                    <button
                      className="primary"
                      onClick={() => {
                        setConfig(best.config);
                        selectDocs([doc.id]);
                        tab("Studio");
                      }}
                    >
                      Review in Studio <ArrowRight size={15} />
                    </button>
                    <button onClick={() => tab("Lab")}>
                      <FlaskConical size={15} />
                      Report
                    </button>
                  </div>
                  <details
                    onToggle={(e) => {
                      if (e.currentTarget.open && details?.id !== run.id)
                        act(async () =>
                          show(await api<Item>(base + "/items/" + run.id)),
                        );
                    }}
                  >
                    <summary>Why this result?</summary>
                    {run.data.events.map((msg, i) => (
                      <p key={i}>{msg}</p>
                    ))}
                    {details?.id === run.id &&
                      details.data.dataset?.map((ex, i) => (
                        <div className="excerpt" key={i}>
                          <p>
                            <strong>{ex.question}</strong>
                            <br />
                            {ex.evidence}
                          </p>
                        </div>
                      ))}
                  </details>
                </>
              )}
              {!active && !best && run.state === "ready" && (
                <p>
                  No configuration met the latency limit. Review the trials in
                  Lab.
                </p>
              )}
            </>
          )}
          {!active && (!run || !best || run.state !== "ready") && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => act(() => api(base + "/recommend/" + doc.id, {}))}
            >
              Find a pipeline <ArrowRight size={15} />
            </button>
          )}
          {active && (
            <button
              disabled={busy}
              onClick={() => act(() => api(base + "/cancel/" + run.id, {}))}
            >
              Cancel study
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
