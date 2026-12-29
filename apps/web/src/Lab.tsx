import { useState } from "react";
import { useProject, title, type Example, type Item } from "./project";
import { api, download } from "./client";
import { Select } from "./main";

export function Lab({ draft }: { draft: Example }) {
  const { items, base, act, pipes, busy, docs } = useProject();
  const datasets = items.filter((i) => i.kind === "dataset");
  const [rows, R] = useState([draft]),
    [name, N] = useState("Evaluation set"),
    [method, M] = useState("autopilot"),
    [objective, O] = useState("mrr"),
    [ds, D] = useState(""),
    [limit, L] = useState(6),
    [seconds, S] = useState(180),
    [max_ms, P] = useState(3000),
    [target, T] = useState(1),
    [ids, I] = useState(pipes.slice(0, 2).map((p) => p.id));
  const dataset = datasets.find((i) => i.id === ds) || datasets[0];
  const configs = pipes
    .filter((p) => ids.includes(p.id))
    .map((p) => p.data.config);
  const trials = method === "manual" ? configs.length : limit;
  const count =
    dataset?.data.examples.filter((e) => e.split !== "test").length || 0;
  function edit(index: number, key: string, value: unknown) {
    R(rows.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }
  return (
    <>
      <details className="panel" open={!dataset || !!draft.question}>
        <summary>New evaluation dataset</summary>
        <label>
          Dataset name
          <input value={name} onChange={(e) => N(e.target.value)} />
        </label>
        {rows.map((r, i) => (
          <div className="fields" key={i}>
            <label>
              Question {i + 1}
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
            Import JSON
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  act(async () => {
                    const data = JSON.parse(await f.text());
                    if (
                      !Array.isArray(data) ||
                      !data.every(
                        (r) => r.question && Array.isArray(r.relevant),
                      )
                    )
                      throw Error(
                        "Expected a list of questions with relevant ID arrays",
                      );
                    R(data);
                  });
              }}
            />
          </label>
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
                    {d.name} · {d.data.examples.length} questions
                  </option>
                ))}
              </select>
            </label>
            <Select
              label="Search method"
              options={["manual", "autopilot", "random"]}
              value={method}
              set={M}
            />
            <Select
              label="Maximize"
              options={["mrr", "ndcg", "recall", "precision", "answer_f1"]}
              value={objective}
              set={O}
            />
            {method !== "manual" && (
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
          <p>
            {method === "manual"
              ? "Compare selected configurations"
              : "Select a baseline for local search"}
            . Trials use current document versions.
          </p>
          <div className="row controls">
            {pipes.map((p) => (
              <label className="check" key={p.id}>
                <input
                  disabled={p.data.config.provider !== "Extractive"}
                  type={method === "manual" ? "checkbox" : "radio"}
                  checked={
                    method === "manual"
                      ? ids.includes(p.id)
                      : configs[0] === p.data.config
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
          <p>
            {trials} trials × {count} search questions · local extractive only ·
            0 provider calls · test split reserved for finalist
          </p>
          <button
            className="primary"
            disabled={busy || !configs.length || trials * count > 600}
            onClick={() =>
              act(
                () =>
                  api(base + "/runs", {
                    name: dataset.name + " / " + method,
                    dataset: dataset.id,
                    method,
                    configs:
                      method === "manual" ? configs : configs.slice(0, 1),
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
  const { act, base, tab, setConfig, remove } = useProject(),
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
      <pre>{d.events.join("\n")}</pre>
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
                      </td>
                      {keys.map((k) => (
                        <td key={k}>{t.metrics[k]?.toFixed(3) ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <details>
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
                on {rows[0].metrics.n} questions.{" "}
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
              <button
                onClick={() => {
                  setConfig(rows[d.best!].config);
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
      {detail &&
        detail.data.trials.map((t, i) => (
          <details key={i}>
            <summary>Trial {i + 1} · results and configuration</summary>
            <pre>{JSON.stringify(t, null, 2)}</pre>
          </details>
        ))}
    </div>
  );
}
