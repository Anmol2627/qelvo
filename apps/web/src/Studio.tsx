import { useState } from "react";
import {
  Download,
  ChevronRight,
  FileText,
  UploadCloud,
  Play,
  ScanSearch,
  Trash2,
} from "lucide-react";
import {
  api,
  download,
  settings,
  type Config,
  type Hit,
  type Result,
} from "./client";
import { Select } from "./main";
import { title, type Item, useProject } from "./project";

export function Knowledge() {
  const { docs, act, base, busy, tab, remove } = useProject(),
    [doc, D] = useState<Item>(),
    [drag, highlight] = useState(false);
  const upload = (files: File[]) =>
    act(async () => {
      for (const file of files) {
        const data = new FormData();
        data.append("file", file);
        await api(base + "/upload", data);
      }
    }, "Upload queued");
  return (
    <>
      <div
        className={"panel upload" + (drag ? " dragging" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          highlight(true);
        }}
        onDragLeave={() => highlight(false)}
        onDrop={(e) => {
          e.preventDefault();
          highlight(false);
          if (!busy) upload(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="setupicon">
          <UploadCloud size={24} />
        </div>
        <h3>Drop documents here</h3>
        <p>
          PDF, DOCX, TXT, Markdown, CSV, JSON or HTML ·{" "}
          {settings.upload / 1048576} MB per file
        </p>
        <label className="btn primary filebtn">
          Browse files
          <input
            type="file"
            aria-label="Upload documents"
            multiple
            disabled={busy}
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              if (files.length) upload(files);
            }}
          />
        </label>
      </div>
      {!docs.length && (
        <div className="sampleline row">
          <FileText size={22} />
          <div>
            <strong>Try a sample document</strong>
            <p>Use a short support guide to test your first pipeline.</p>
          </div>
          <span className="spacer" />
          <button
            disabled={busy}
            onClick={() =>
              upload([
                new File(
                  [
                    "# Returns\nUnused products can be returned within 30 days of delivery.\n# Shipping\nStandard shipping takes three to five business days.\n# Warranty\nThe warranty covers manufacturing defects for two years.",
                  ],
                  "Sample support guide.md",
                  { type: "text/markdown" },
                ),
              ])
            }
          >
            Add sample
          </button>
        </div>
      )}
      {docs.map((d) => (
        <div className="row record" key={d.id}>
          <FileText size={18} />
          <strong>{title(d)}</strong>
          <small>
            {d.state} {d.error}
          </small>
          <span className="spacer" />
          {d.state === "ready" && (
            <>
              <small>{d.data.profile.tokens} tokens</small>
              <button
                onClick={() =>
                  act(async () => D(await api<Item>(base + "/items/" + d.id)))
                }
              >
                Inspect
              </button>
            </>
          )}
          {d.state === "failed" && (
            <button onClick={() => act(() => api(base + "/retry/" + d.id, {}))}>
              Retry
            </button>
          )}
          <button aria-label={"Delete " + d.name} onClick={() => remove(d)}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      {doc && docs.some((d) => d.id === doc.id) && (
        <div className="panel">
          <h3>{title(doc)}</h3>
          <div className="stats">
            {Object.entries(doc.data.profile).map(([k, v]) => (
              <div key={k}>
                <small>{k.replace("_", " ")}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {doc.data.sections.map((s, i) => (
            <details key={i} open={i === 0}>
              <summary>
                Page {s.page} · {s.heading || "Text"}
              </summary>
              <pre>{s.text}</pre>
            </details>
          ))}
        </div>
      )}
      {docs.some((d) => d.state === "ready") && (
        <button className="primary" onClick={() => tab("Studio")}>
          Build pipeline <ChevronRight size={16} />
        </button>
      )}
    </>
  );
}

function Inspector({ id }: { id: string }) {
  const { act, base } = useProject();
  const [info, I] = useState<{
      chunks: Hit[];
      points: number[][];
      index_ms: number;
    }>(),
    [selected, S] = useState(0);
  const chunk = info?.chunks[selected];
  return (
    <div>
      <button
        onClick={() => act(async () => I(await api(base + "/inspect/" + id)))}
      >
        <ScanSearch size={15} />
        Inspect chunks
      </button>
      {info && chunk && (
        <>
          <p>
            {info.chunks.length} chunks · {info.index_ms.toFixed(1)} ms to index
          </p>
          <svg className="plot" viewBox="0 0 320 160">
            {info.points.map(([x, y], i) => (
              <circle
                key={i}
                cx={160 + x * 130}
                cy={80 + y * 68}
                r={selected === i ? 6 : 4}
                fill={selected === i ? "#ff581c" : "#777773"}
                onClick={() => S(i)}
              >
                <title>
                  {info.chunks[i].name} · chunk {i + 1}
                </title>
              </circle>
            ))}
          </svg>
          <small>
            PCA projection. Distance here does not establish retrieval quality.
          </small>
          <select
            aria-label="Chunk"
            value={selected}
            onChange={(e) => S(Number(e.target.value))}
          >
            {info.chunks.map((c, i) => (
              <option value={i} key={i}>
                #{i + 1} · {c.name} · p. {c.page} · {c.tokens} tokens
              </option>
            ))}
          </select>
          <pre>
            <mark>{chunk.text.slice(0, chunk.overlap_end)}</mark>
            {chunk.text.slice(chunk.overlap_end)}
          </pre>
        </>
      )}
    </div>
  );
}
export function Studio() {
  const {
      items,
      config: c,
      setConfig: C,
      act,
      base,
      busy,
      tab,
      remove,
      docs,
    } = useProject(),
    [name, N] = useState("Baseline"),
    [stage, S] = useState(0);
  const providers = items.filter((i) => i.kind === "provider");
  const versions = items.filter((i) => i.kind === "pipeline");
  const opts = (label: string, key: keyof Config, list: string[]) => (
    <Select
      label={label}
      value={String(c[key])}
      options={list}
      set={(v) => C({ ...c, [key]: v })}
    />
  );
  const num = (
    label: string,
    key: keyof Config,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number(c[key])}
        onChange={(e) => C({ ...c, [key]: Number(e.target.value) })}
      />
    </label>
  );
  const stages = ["Chunking", "Embedding", "Retrieval", "Generation"];
  return (
    <>
      <div className="panel">
        <div className="flow">
          {[c.chunk, c.model, c.retrieval, c.provider].map((v, i) => (
            <button
              key={i}
              className={stage === i ? "chosen" : ""}
              onClick={() => S(i)}
            >
              <small>
                0{i + 1} / {stages[i]}
              </small>
              {v}
            </button>
          ))}
        </div>
        <div className="fields">
          {stage === 0 && (
            <>
              {opts("Chunk strategy", "chunk", [
                "fixed",
                "recursive",
                "sentence",
                "semantic",
                "structure",
                "parent-child",
              ])}
              {num("Chunk size · tokens", "size", 16, 240)}
              {num("Overlap · tokens", "overlap", 0, c.size / 2)}
              {c.chunk === "semantic" &&
                num("Similarity threshold", "semantic", -1, 1, 0.05)}
            </>
          )}
          {stage === 1 && (
            <>
              {opts("Embedding model", "model", ["MiniLM", "BGE"])}
              <p>
                {c.model === "BGE"
                  ? "BGE small English v1.5 · CLS"
                  : "all-MiniLM-L6-v2 · mean"}{" "}
                pooling · 384 dimensions · cosine similarity
              </p>
            </>
          )}
          {stage === 2 && (
            <>
              {opts("Method", "retrieval", [
                "hybrid",
                "dense",
                "BM25",
                "RRF",
                "MMR",
              ])}
              {opts("Architecture", "mode", [
                "standard",
                "advanced",
                "corrective",
                "adaptive",
                "agentic",
              ])}
              {opts("Query transform", "transform", [
                "none",
                "rewrite",
                "multi",
                "decompose",
              ])}
              {num("Top K", "k", 1, 20)}
              {num("Candidates", "candidates", c.k, 100)}
              {num("Dense weight / MMR relevance", "alpha", 0, 1, 0.05)}
              {num("Score threshold", "threshold", -1, 10, 0.001)}
              {num("Context token limit", "budget", 16, 6000)}
              {opts("Filter by source · blank for all", "source", [
                "",
                ...new Set(docs.map((d) => d.name)),
              ])}
              <label className="check">
                <input
                  type="checkbox"
                  checked={c.rerank}
                  onChange={(e) => C({ ...c, rerank: e.target.checked })}
                />{" "}
                Rerank by term coverage
              </label>
              {num("Cross-encoder depth · 0 disables", "cross_depth", 0, 20)}
            </>
          )}
          {stage === 3 && (
            <>
              <Select
                label="Provider"
                value={c.provider}
                options={["Extractive", ...providers.map((i) => i.name)]}
                set={(provider) =>
                  C({
                    ...c,
                    provider,
                    llm:
                      providers.find((i) => i.name === provider)?.data
                        .models[0] || "",
                  })
                }
              />
              {c.provider === "Extractive" ? (
                <p>
                  Quote the highest-overlap sentence with its source. Connect a
                  model in Settings for generative answers.
                </p>
              ) : (
                <>
                  {opts(
                    "Model",
                    "llm",
                    providers.find((i) => i.name === c.provider)?.data.models ||
                      [],
                  )}
                  {num("Temperature", "temperature", 0, 2, 0.1)}
                  {num("Output tokens", "output", 32, 1500)}
                  <label>
                    System prompt
                    <textarea
                      value={c.prompt}
                      onChange={(e) => C({ ...c, prompt: e.target.value })}
                    />
                  </label>
                  <p>
                    Questions and retrieved text will be sent to {c.provider}.
                    Provider charges may apply.
                  </p>
                </>
              )}
            </>
          )}
        </div>
        <div className="row controls">
          <input
            aria-label="Pipeline name"
            value={name}
            onChange={(e) => N(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || !name}
            onClick={() =>
              act(
                () => api(base + "/pipelines", { name, config: c }),
                "Index job queued",
              )
            }
          >
            Save & index
          </button>
          <button onClick={() => download("pipeline.json", c)}>
            Save JSON
          </button>
          <label className="filebtn">
            Import JSON
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  act(async () =>
                    C({ ...settings.config, ...JSON.parse(await file.text()) }),
                  );
              }}
            />
          </label>
        </div>
        <p>
          Uses the latest ready version of each document. Saving creates a new
          pipeline version.
        </p>
      </div>
      {versions.length > 0 && <h3>Versions</h3>}
      <div className="pair">
        {versions.map((v) => (
          <div className="panel" key={v.id}>
            <h4>
              {title(v)} · {v.state}
            </h4>
            <p>
              {v.data.config.chunk} / {v.data.config.model} /{" "}
              {v.data.config.retrieval} / k={v.data.config.k}
            </p>
            {v.error && <p role="alert">{v.error}</p>}
            <div className="row controls">
              <button
                onClick={() => {
                  N(v.name);
                  C(v.data.config);
                }}
              >
                Load version
              </button>
              {v.state === "ready" && (
                <>
                  <button onClick={() => tab("Playground")}>
                    <Play size={14} /> Query
                  </button>
                  <button
                    onClick={() =>
                      act(async () =>
                        download(
                          "qelvo.zip",
                          await api<Blob>(base + "/export/" + v.id),
                        ),
                      )
                    }
                  >
                    <Download size={14} />
                    Export
                  </button>
                </>
              )}
              {v.state === "failed" && (
                <button
                  onClick={() => act(() => api(base + "/retry/" + v.id, {}))}
                >
                  Retry
                </button>
              )}
              <button aria-label="Delete pipeline" onClick={() => remove(v)}>
                <Trash2 size={14} />
              </button>
            </div>
            {v.state === "ready" && <Inspector id={v.id} />}
          </div>
        ))}
      </div>
    </>
  );
}
export function Playground({ save }: { save: (q: string, d: string) => void }) {
  const { pipes, base, tab, busy, act } = useProject(),
    [q, Q] = useState(""),
    [ids, I] = useState(pipes.slice(0, 2).map((p) => p.id)),
    [results, R] = useState<{ id: string; r?: Result; error?: string }[]>([]);
  if (!pipes.length)
    return (
      <button onClick={() => tab("Studio")}>Index a pipeline in Studio</button>
    );
  return (
    <>
      <div className="panel">
        <h4>Compare up to four versions</h4>
        <div className="row controls">
          {pipes.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={ids.includes(p.id)}
                onChange={(e) =>
                  I(
                    e.target.checked
                      ? [...ids, p.id].slice(0, 4)
                      : ids.filter((i) => i !== p.id),
                  )
                }
              />
              {title(p)}
            </label>
          ))}
        </div>
        <form
          className="row controls"
          onSubmit={(e) => {
            e.preventDefault();
            act(async () =>
              R(
                await Promise.all(
                  ids.map(async (id) => {
                    try {
                      return {
                        id,
                        r: await api<Result>(base + "/query/" + id, {
                          query: q,
                        }),
                      };
                    } catch (e) {
                      return { id, error: (e as Error).message };
                    }
                  }),
                ),
              ),
            );
          }}
        >
          <input
            placeholder="Ask your documents a question"
            required
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <button className="primary" disabled={!ids.length || busy}>
            Run query
          </button>
        </form>
      </div>
      {results.length > 0 && (
        <button onClick={() => download("comparison.json", results)}>
          Export comparison
        </button>
      )}
      <div className="pair">
        {results.map(({ id, r, error }) => (
          <div key={id} className="panel">
            <h3>{pipes.find((p) => p.id === id)?.name || "Removed version"}</h3>
            {error && <p role="alert">{error}</p>}
            {r && (
              <>
                <small>
                  {r.latency_ms.toFixed(2)} ms · {r.context_tokens} context
                  tokens · cost unknown
                </small>
                <p>{r.answer}</p>
                {r.sources.map((s, i) => (
                  <details key={i}>
                    <summary>
                      [{i + 1}] {s.name} · p. {s.page} · {s.score.toFixed(3)}
                    </summary>
                    <pre>{s.text}</pre>
                  </details>
                ))}
                <details>
                  <summary>Retrieval trace</summary>
                  <pre>
                    {JSON.stringify(
                      { passes: r.passes, candidates: r.trace, usage: r.usage },
                      null,
                      2,
                    )}
                  </pre>
                </details>
                <button
                  onClick={() => save(r.query, r.sources[0]?.document || "")}
                >
                  Review in Lab
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
