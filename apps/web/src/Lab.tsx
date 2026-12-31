import { useState, useRef } from "react";
import { useProject, title, type Example, type Item } from "./project";
import { api, download, type Config } from "./client";
import { Select } from "./main";
import { DatasetAssistant } from "./DatasetAssistant";

function variants(c: Config, field: string): Config[] {
  const options: Record<string, (string | number | boolean)[]> = {
    chunk: [
      "fixed",
      "recursive",
      "structure",
      "sentence",
      "semantic",
      "parent-child",
    ],
    size: [48, 96, 144, 192, 240].filter((n) => n >= 2 * c.overlap),
    overlap: [0, 8, 16, 32, 48].filter((n) => n <= c.size / 2),
    model: ["MiniLM", "BGE"],
    metric: ["cosine", "euclidean", "manhattan"],
    backend: ["numpy", "faiss"],
    retrieval: ["dense", "BM25", "hybrid", "RRF", "MMR"],
    k: [1, 3, 5, 10, 20].filter((n) => n <= c.candidates),
    transform: ["none", "rewrite", "multi", "decompose", "expand"],
    rerank: [true, false],
    cross_depth: [0, 3, 5, 10].filter((n) => n <= c.candidates),
  };
  return [
    c,
    ...options[field]
      .filter((v) => v !== c[field as keyof Config])
      .map((v) => ({ ...c, [field]: v })),
  ];
}
const fields: Record<string, string> = {
  chunk: "Chunk strategy",
  size: "Chunk size",
  overlap: "Overlap",
  model: "Embedding model",
  metric: "Similarity metric",
  backend: "Vector search",
  retrieval: "Retrieval method",
  k: "Top K",
  transform: "Query transform",
  rerank: "Term reranking",
  cross_depth: "Cross-encoder depth",
};

export function Lab({ draft }: { draft: Example }) {
  const { items, base, act, pipes, busy, docs, remove } = useProject();
  const datasets = items.filter((i) => i.kind === "dataset");
  const editor = useRef<HTMLDetailsElement>(null);
  const [rows, R] = useState([draft]),
    [name, N] = useState("Evaluation set"),
    [method, M] = useState("autopilot"),
    [field, F] = useState("model"),
    [objective, O] = useState("mrr"),
    [ds, D] = useState(""),
    [limit, L] = useState(6),
    [seconds, S] = useState(180),
    [max_ms, P] = useState(3000),
    [target, T] = useState(1),
    [ids, I] = useState(pipes.slice(0, 2).map((p) => p.id));
  const dataset = datasets.find((i) => i.id === ds) || datasets[0];
  const selected = ids.flatMap((id) => pipes.filter((p) => p.id === id));
  const baseline = selected[0];
  const manual = method === "manual";
  const sweep = method === "sweep";
  const local = selected.map((p) => ({
    ...p.data.config,
    provider: "Extractive",
    llm: "",
  }));
  const configs = manual
    ? local
    : sweep && local.length
      ? variants(local[0], field)
      : local.slice(0, 1);
  const trials = manual || sweep ? configs.length : limit;
  const count =
    dataset?.data.examples.filter((e) => e.split !== "test").length || 0;
  function edit(index: number, key: string, value: unknown) {
    R(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }
  return (
    <>
      <DatasetAssistant
        rows={rows}
        append={(generated) => {
          const keep = rows.filter(
            (r) =>
              r.question.trim() ||
              r.expected ||
              r.evidence ||
              r.relevant.length,
          );
          R([...keep, ...generated]);
          if (editor.current) {
            editor.current.open = true;
            editor.current.scrollIntoView({ block: "start" });
          }
        }}
      />
      <details
        ref={editor}
        className="panel"
        open={!dataset || !!draft.question}
      >
        <summary>New evaluation dataset</summary>
        <p>
          Check each source label before saving. Add a short exact passage to
          test whether search finds the right part of a document. Leave it empty
          to score the entire file.
        </p>
        <label>
          Dataset name
          <input value={name} onChange={(e) => N(e.target.value)} />
        </label>
        {rows.map((r, i) => (
          <div className="fields" key={i}>
            <label>
              Question {i + 1}
              {r.category?.startsWith("synthetic/") && (
                <small>Drafted with {r.category.slice(10)}</small>
              )}
              <input
                value={r.question}
                onChange={(e) => edit(i, "question", e.target.value)}
              />
            </label>
            <label>
              Expected answer
              <input
                value={r.expected}
                onChange={(e) => edit(i, "expected", e.target.value)}
              />
            </label>
            <label>
              Relevant document
              <select
                value={r.relevant[0] || ""}
                onChange={(e) =>
                  edit(i, "relevant", e.target.value ? [e.target.value] : [])
                }
              >
                <option value="">Unlabeled</option>
                {docs
                  .filter((d) => d.state === "ready")
                  .map((d) => (
                    <option value={d.id} key={d.id}>
                      {title(d)}
                    </option>
                  ))}
              </select>
            </label>
            <Select
              label="Split"
              options={["dev", "validation", "test"]}
              value={r.split}
              set={(v) => edit(i, "split", v)}
            />
            <label>
              Required passage (optional)
              <input
                maxLength={500}
                value={r.evidence || ""}
                onChange={(e) => edit(i, "evidence", e.target.value)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={r.answerable}
                onChange={(e) => edit(i, "answerable", e.target.checked)}
              />
              Answerable
            </label>
            <button onClick={() => R(rows.filter((_, n) => n !== i))}>
              Remove
            </button>
          </div>
        ))}
        <div className="row controls">
          <button
            onClick={() =>
              R([...rows, { ...draft, question: "", relevant: [] }])
            }
          >
            Add question
          </button>
          <label className="filebtn">
            Import CSV or JSON
            <input
              type="file"
              accept=".json,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f)
                  act(async () => {
                    const data = new FormData();
                    data.append("file", f);
                    R(await api<Example[]>(base + "/datasets/preview", data));
                  });
              }}
            />
          </label>
          <button
            onClick={() =>
              download(
                "questions.csv",
                "question,expected,evidence,relevant,split,answerable\n",
              )
            }
          >
            CSV template
          </button>
          <button onClick={() => download("questions.json", rows)}>
            Save draft JSON
          </button>
          <button
            className="primary"
            disabled={busy || !rows.length || rows.some((r) => !r.question)}
            onClick={() =>
              act(
                async () =>
                  D(await api(base + "/datasets", { name, examples: rows })),
                "Dataset saved",
              )
            }
          >
            Save dataset
          </button>
        </div>
      </details>
      {dataset && (
        <div className="panel">
          <h3>New experiment</h3>
          <div className="fields">
            <label>
              Dataset
              <select value={dataset.id} onChange={(e) => D(e.target.value)}>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.data.examples.length}{" "}
                    {d.data.examples.length === 1 ? "question" : "questions"}
                  </option>
                ))}
              </select>
            </label>
            <Select
              label="Search method"
              options={["manual", "sweep", "autopilot", "random"]}
              value={method}
              set={M}
            />
            <Select
              label="Maximize"
              options={["mrr", "ndcg", "recall", "precision", "answer_f1"]}
              value={objective}
              set={O}
            />
            {sweep && (
              <label>
                Compare one setting
                <select value={field} onChange={(e) => F(e.target.value)}>
                  {Object.entries(fields).map(([v, label]) => (
                    <option value={v} key={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!manual && !sweep && (
              <label>
                Max trials
                <input
                  type="number"
                  value={limit}
                  onChange={(e) => L(+e.target.value)}
                  min={1}
                  max={24}
                />
              </label>
            )}
            <label>
              Runtime limit · seconds
              <input
                type="number"
                value={seconds}
                onChange={(e) => S(+e.target.value)}
              />
            </label>
            <label>
              P95 ceiling · ms
              <input
                type="number"
                value={max_ms}
                onChange={(e) => P(+e.target.value)}
              />
            </label>
            {method === "autopilot" && (
              <label>
                Target score
                <input
                  type="number"
                  value={target}
                  min="0"
                  max="1"
                  step=".01"
                  onChange={(e) => T(+e.target.value)}
                />
              </label>
            )}
          </div>
          <div className="row controls">
            <button
              onClick={() => {
                R(dataset.data.examples);
                N(dataset.name.slice(0, 70) + " copy");
                const form = editor.current;
                if (form) {
                  form.open = true;
                  form.scrollIntoView();
                }
              }}
            >
              Copy to draft
            </button>
            <button
              onClick={() => download("dataset.json", dataset.data.examples)}
            >
              Export dataset
            </button>
            <button onClick={() => remove(dataset)}>Delete dataset</button>
          </div>
          <p>
            {method === "manual"
              ? "Compare selected configurations"
              : "Select a baseline for local search"}
            .{" "}
            {baseline
              ? "All trials use the files from " + title(baseline) + "."
              : "Select a saved pipeline."}
          </p>
          <div className="row controls">
            {pipes.map((p) => (
              <label className="check" key={p.id}>
                <input
                  type={method === "manual" ? "checkbox" : "radio"}
                  checked={
                    method === "manual"
                      ? ids.includes(p.id)
                      : baseline?.id === p.id
                  }
                  onChange={(e) =>
                    I(
                      method !== "manual"
                        ? [p.id]
                        : e.target.checked
                          ? [...ids, p.id]
                          : ids.filter((i) => i !== p.id),
                    )
                  }
                />
                {title(p)}
              </label>
            ))}
          </div>
          {sweep && baseline && (
            <div className="insight">
              <strong>Change only {fields[field].toLowerCase()}</strong>
              <div className="changes">
                {configs.map((c, i) => (
                  <span key={i}>
                    {i === 0 ? "Baseline · " : ""}
                    {String(c[field as keyof Config])}
                  </span>
                ))}
              </div>
              {configs.length < 2 && (
                <small>
                  Adjust the candidate count or overlap to allow more values.
                </small>
              )}
              {baseline.data.config.retrieval === "BM25" &&
                ["metric", "backend", "model"].includes(field) && (
                  <small>
                    BM25 uses keyword scores. Use dense retrieval to measure
                    embedding differences.
                  </small>
                )}
            </div>
          )}
          <p>
            {trials} {trials === 1 ? "trial" : "trials"} × {count} search{" "}
            {count === 1 ? "question" : "questions"} · local extractive only · 0
            provider calls · test split reserved for finalist
          </p>
          <button
            className="primary"
            disabled={
              busy ||
              !configs.length ||
              (sweep && trials < 2) ||
              trials * count > 600
            }
            onClick={() =>
              act(
                () =>
                  api(base + "/runs", {
                    name:
                      dataset.name.slice(0, 48) +
                      " / " +
                      (sweep ? fields[field] : method),
                    dataset: dataset.id,
                    baseline: baseline.id,
                    method: sweep ? "manual" : method,
                    configs,
                    objective,
                    max_ms,
                    trials,
                    seconds,
                    target,
                  }),
                "Experiment queued",
              )
            }
          >
            Start experiment
          </button>
        </div>
      )}
      {items
        .filter((i) => i.kind === "run")
        .map((run) => (
          <Report run={run} key={run.id} />
        ))}
    </>
  );
}
function Report({ run }: { run: Item }) {
  const { act, base, tab, setConfig, selectDocs, remove, busy } = useProject(),
    [sort, Sort] = useState(run.data.settings.objective),
    [detail, D] = useState<Item>();
  const d = run.data,
    objective = d.settings.objective,
    rows = d.trials.map((t, i) => ({ ...t, i })),
    max = Math.max(...rows.map((t) => t.metrics.p95), 1);
  const keys = [
    "mrr",
    "precision",
    "recall",
    "ndcg",
    "hit",
    "answer_f1",
    "citation_coverage",
    "citation_correctness",
    "abstention_correct",
    "p50",
    "p95",
    "tokens",
  ];
  return (
    <div className="panel">
      <h3>
        {run.name} · {run.state}
      </h3>
      <p>
        {rows.length} of {d.settings.trials} trials · {d.elapsed.toFixed(2)}s ·{" "}
        {d.stop || run.error || "In progress"}
      </p>
      <progress value={rows.length} max={d.settings.trials} />
      {d.recommendation && (
        <div className="advice">
          Provisional document study · {d.probes} synthetic searches using terms
          from the uploaded text. Validate with independent questions before
          relying on the result.
        </div>
      )}
      <details>
        <summary>Run log and sources</summary>
        <pre>{d.events.join("\n")}</pre>
        {d.sources?.map((s) => (
          <p key={s.id}>
            {s.name} · v{s.version}
          </p>
        ))}
      </details>
      {rows.length > 0 && (
        <>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Trial</th>
                  <th>Pipeline</th>
                  {keys.map((k) => (
                    <th key={k}>
                      <button onClick={() => Sort(k)}>
                        {k}
                        {sort === k ? " ↓" : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...rows]
                  .sort(
                    (a, b) =>
                      (b.metrics[sort] - a.metrics[sort]) *
                      (sort === "p95" || sort === "p50" ? -1 : 1),
                  )
                  .map((t) => (
                    <tr key={t.i}>
                      <td>
                        {t.i + 1}
                        {d.best === t.i ? " ★" : ""}
                      </td>
                      <td>
                        {t.config.model} / {t.config.retrieval} · K {t.config.k}{" "}
                        · {t.config.chunk} {t.config.size}
                        <br />
                        <small>
                          {differences(rows[0].config, t.config).join(" · ") ||
                            (t.i ? "Same configuration" : "Baseline")}
                        </small>
                      </td>
                      {keys.map((k) => (
                        <td key={k}>{t.metrics[k]?.toFixed(3) ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <details open>
            <summary>Quality vs P95 latency · {objective}</summary>
            <svg className="plot" viewBox="0 0 340 150">
              {rows.map((t) => (
                <circle
                  key={t.i}
                  cx={20 + (300 * t.metrics.p95) / max}
                  cy={130 - 110 * t.metrics[objective]}
                  fill={
                    rows.some(
                      (r) =>
                        r.metrics[objective] >= t.metrics[objective] &&
                        r.metrics.p95 < t.metrics.p95,
                    )
                      ? "#999"
                      : "#fa5517"
                  }
                  r="5"
                >
                  <title>
                    Trial {t.i + 1} · {t.metrics.p95.toFixed(1)} ms
                  </title>
                </circle>
              ))}
            </svg>
            <small>
              Orange indicates the Pareto frontier. P95 ranges from 0 to{" "}
              {max.toFixed(1)} ms. Higher is better for {objective}.
            </small>
          </details>
          {d.best != null ? (
            <>
              <p>
                Trial {d.best + 1} leads within the latency ceiling. Δ{" "}
                {objective} vs baseline{" "}
                {(
                  rows[d.best].metrics[objective] - rows[0].metrics[objective]
                ).toFixed(3)}{" "}
                on {rows[0].metrics.n}{" "}
                {rows[0].metrics.n === 1 ? "question" : "questions"}.{" "}
                {rows.filter(
                  (t) =>
                    t.metrics[objective] === rows[d.best!].metrics[objective] &&
                    t.metrics.p95 <= d.settings.max_ms,
                ).length > 1
                  ? "Tied on quality. Lower P95 latency breaks ties. "
                  : ""}
                {rows[0].metrics.n < 30
                  ? "Small sample. Validate on more questions."
                  : ""}
              </p>
              {d.held_out && (
                <p>
                  Held-out {objective} ·{" "}
                  {d.held_out.metrics[objective]?.toFixed(3) ?? "unavailable"} (
                  {d.held_out.metrics.n} questions)
                </p>
              )}
              <div className="insight">
                <strong>
                  {d.best === 0 ? "Keep the baseline" : "Changes from baseline"}
                </strong>
                <div className="changes">
                  {differences(rows[0].config, rows[d.best].config).map(
                    (change) => (
                      <span key={change}>{change}</span>
                    ),
                  )}
                </div>
                <p>
                  P95 {rows[0].metrics.p95.toFixed(1)} →{" "}
                  {rows[d.best].metrics.p95.toFixed(1)} ms · average context{" "}
                  {rows[0].metrics.tokens.toFixed(0)} →{" "}
                  {rows[d.best].metrics.tokens.toFixed(0)} tokens
                </p>
                <small>
                  {rows[d.best].metrics.hit < 1
                    ? "Inspect missed questions and try a larger K or a different ranker."
                    : !d.held_out
                      ? "Reserve test questions to check the result on unseen examples."
                      : "Review the held-out results before choosing this configuration."}
                </small>
              </div>
              <button
                onClick={() => {
                  setConfig(rows[d.best!].config);
                  selectDocs(d.documents);
                  tab("Studio");
                }}
              >
                Review selection in Studio
              </button>
            </>
          ) : (
            <p>No eligible trial yet.</p>
          )}
        </>
      )}
      <div className="row controls">
        {run.state === "ready" && (
          <button
            disabled={busy}
            onClick={() =>
              act(
                () => api(base + "/runs/" + run.id + "/replay", {}),
                "Replay queued with the original documents and trial configurations",
              )
            }
          >
            Replay experiment
          </button>
        )}
        {["queued", "running"].includes(run.state) && (
          <button
            onClick={() => act(() => api(base + "/cancel/" + run.id, {}))}
          >
            Cancel
          </button>
        )}
        {["failed", "cancelled"].includes(run.state) && (
          <button onClick={() => act(() => api(base + "/retry/" + run.id, {}))}>
            Resume
          </button>
        )}
        <button
          onClick={() =>
            act(async () => D(await api(base + "/items/" + run.id)))
          }
        >
          Inspect questions
        </button>
        <button
          onClick={() =>
            act(async () =>
              download("report.json", await api(base + "/items/" + run.id)),
            )
          }
        >
          JSON
        </button>
        <button
          onClick={() =>
            download(
              "metrics.csv",
              [
                keys.join(","),
                ...rows.map((r) => keys.map((k) => r.metrics[k]).join(",")),
              ].join("\n"),
            )
          }
        >
          CSV
        </button>
        <button onClick={() => remove(run)}>Delete</button>
      </div>
      {detail && detail.data.trials[0] && (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Question</th>
                {detail.data.trials.map((_, i) => (
                  <th key={i}>
                    Trial {i + 1} · {objective}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.data.trials[0].rows.map((row, i) => (
                <tr key={i}>
                  <td>{row.question}</td>
                  {detail.data.trials.map((t, j) => (
                    <td key={j}>
                      {t.rows[i].scores[objective]?.toFixed(3) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {detail &&
        detail.data.trials.map((t, i) => (
          <details key={i} open={i === d.best}>
            <summary>Trial {i + 1} · results and configuration</summary>
            <button
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const samples = await api<unknown[]>(
                    base + "/runs/" + run.id + "/ragas/" + (i + 1),
                  );
                  download(
                    "ragas-trial-" + (i + 1) + ".jsonl",
                    samples.map((row) => JSON.stringify(row)).join("\n") + "\n",
                  );
                })
              }
            >
              Export Ragas JSONL
            </button>
            <p>
              Includes responses, retrieved text and reference labels for
              development and validation questions. Run Ragas separately to
              score these rows.
            </p>
            <pre>{JSON.stringify(t, null, 2)}</pre>
          </details>
        ))}
    </div>
  );
}

function differences(base: Config, c: Config) {
  return (Object.keys(c) as (keyof Config)[])
    .filter((k) => c[k] !== base[k])
    .map((k) => (fields[k] || k) + " " + base[k] + " → " + c[k]);
}
