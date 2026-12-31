import { useState, useRef } from "react";
import {
  Download,
  FileCode2,
  Notebook,
  Package,
  X,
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
import { Builder, Preview, activeDocs } from "./Builder";
import { DocumentStudy } from "./DocumentStudy";
import { Vectors } from "./Vectors";

export function Knowledge() {
  const { docs, act, base, busy, tab, remove } = useProject(),
    [doc, D] = useState<Item>(),
    [drag, highlight] = useState(false);
  const upload = (files: File[]) =>
    act(async () => {
      const skipped: string[] = [];
      for (const file of files) {
        const data = new FormData();
        data.append("file", file);
        try {
          await api(base + "/upload", data);
        } catch (error) {
          skipped.push(file.name + " — " + (error as Error).message);
        }
      }
      if (skipped.length)
        throw Error(
          files.length -
            skipped.length +
            " of " +
            files.length +
            " files queued. " +
            skipped.join(" · "),
        );
    }, "Upload queued");
  return (
    <>
      <div
        className={
          "panel upload" +
          (docs.length ? " compactUpload" : "") +
          (drag ? " dragging" : "")
        }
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
      <DocumentStudy />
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
          {doc.data.metadata && (
            <p>
              {[
                doc.data.metadata.title,
                doc.data.metadata.author,
                doc.data.metadata.format.toUpperCase(),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {doc.data.quality && (
            <div className="advice">
              <strong>Extraction review</strong>
              {doc.data.quality.length ? (
                doc.data.quality.map((note) => <p key={note}>{note}</p>)
              ) : (
                <p>
                  No obvious text issues detected. Check the sections below
                  before indexing.
                </p>
              )}
              {doc.data.metadata?.format === "pdf" && (
                <small>
                  PDF headings and tables are estimated from type size and
                  spacing.
                </small>
              )}
            </div>
          )}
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
      dimensions: number;
      vector_bytes: number;
      variance: number;
      norm_range: number[];
      index_ms: number;
    }>(),
    [selected, S] = useState(0);
  const chunk = info?.chunks[selected];
  return (
    <div>
      <button
        aria-expanded={!!info}
        onClick={() =>
          info
            ? I(undefined)
            : act(async () => I(await api(base + "/inspect/" + id)))
        }
      >
        <ScanSearch size={15} />
        Inspect chunks
      </button>{" "}
      <small>Vectors & PCA</small>
      {info && chunk && (
        <>
          <p>
            {info.chunks.length} {info.chunks.length === 1 ? "chunk" : "chunks"}{" "}
            · {info.index_ms.toFixed(1)} ms to index · {info.dimensions}{" "}
            dimensions · {(info.vector_bytes / 1024).toFixed(1)} KiB of vectors
            · L2 norms {info.norm_range.map((n) => n.toFixed(3)).join(" – ")}
          </p>
          {info.points.length > 1 && (
            <svg
              className="plot"
              aria-label="Chunk embeddings in two principal components"
              viewBox="0 0 320 160"
            >
              {info.points.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={160 + x * 72}
                  cy={80 - y * 72}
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
          )}
          <small>
            PCA projection ·{" "}
            {info.points.length > 1
              ? `${(info.variance * 100).toFixed(1)}% of variance shown. Select a dot or choose a chunk below.`
              : "A single chunk has no spread to plot. Inspect its vector below."}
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
          <Vectors
            key={selected}
            id={id}
            selected={selected}
            chunks={info.chunks}
          />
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
      selection,
      selectDocs,
      query,
    } = useProject(),
    [name, N] = useState("Baseline"),
    [code, editCode] = useState<string | null>(null),
    [stage, S] = useState(0);
  const selected = activeDocs(docs, selection);
  async function validate(raw: string) {
    if (raw.length > 32000)
      throw Error("Configuration exceeds 32,000 characters");
    const parsed = JSON.parse(raw);
    const config = await api<Config>(base + "/validate", parsed);
    C(config);
    editCode(null);
  }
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
  return (
    <>
      <div className="panel builder">
        <Builder
          stage={stage}
          select={S}
          code={code}
          edit={editCode}
          validate={validate}
        >
          <>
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
                  {opts("Vector search", "backend", ["numpy", "faiss"])}
                  {opts("Similarity metric", "metric", [
                    "cosine",
                    "euclidean",
                    "manhattan",
                  ])}
                  <p>
                    {c.model === "BGE"
                      ? "BGE small English v1.5 · CLS"
                      : "all-MiniLM-L6-v2 · mean"}{" "}
                    pooling · 384 dimensions · normalized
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
                    "expand",
                    "decompose",
                  ])}
                  {c.transform === "expand" && (
                    <p>
                      Run a second search with up to three terms from the top
                      matching chunks. Inspect the expanded query in the
                      retrieval trace.
                    </p>
                  )}
                  {num("Top K", "k", 1, 20)}
                  {num("Candidates", "candidates", c.k, 100)}
                  {num("Dense weight / MMR relevance", "alpha", 0, 1, 0.05)}
                  {num("Score threshold", "threshold", -1, 1, 0.001)}
                  {num("Context token limit", "budget", 16, 6000)}
                  {opts("Filter by source · blank for all", "source", [
                    "",
                    ...new Set(selected.map((d) => d.name)),
                  ])}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={c.rerank}
                      onChange={(e) => C({ ...c, rerank: e.target.checked })}
                    />{" "}
                    Rerank by term coverage
                  </label>
                  {num(
                    "Cross-encoder depth · 0 disables",
                    "cross_depth",
                    0,
                    20,
                  )}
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
                      Quote the highest-overlap sentence with its source.
                      Connect a model in Settings for generative answers.
                    </p>
                  ) : (
                    <>
                      {opts(
                        "Model",
                        "llm",
                        providers.find((i) => i.name === c.provider)?.data
                          .models || [],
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
                        Questions and retrieved text will be sent to{" "}
                        {c.provider}. Provider charges may apply.
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
            {stage === 0 && selected.length > 0 && (
              <Preview docs={selected} key={selected.map((d) => d.id).join()} />
            )}
            {stage === 1 && (
              <small>
                NumPy and FAISS both search the full index locally. Cosine and
                Euclidean give the same order on unit vectors, but thresholds
                and hybrid scores can change. Distance scores use 1 / (1 +
                distance).
              </small>
            )}
            <div className="row controls actionsbar">
              <input
                aria-label="Pipeline name"
                value={name}
                onChange={(e) => N(e.target.value)}
              />
              <button
                className="primary"
                disabled={
                  busy ||
                  !name.trim() ||
                  !selected.length ||
                  (selection !== null && selected.length !== selection.length)
                }
                onClick={() =>
                  act(
                    () =>
                      api(base + "/pipelines", {
                        name,
                        config: c,
                        documents: selected.map((d) => d.id),
                      }),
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
                    e.target.value = "";
                    if (file)
                      act(async () => {
                        if (file.size > 32000)
                          throw Error(
                            "Choose a pipeline JSON file up to 32 KB",
                          );
                        await validate(await file.text());
                      }, "Configuration imported");
                  }}
                />
              </label>
            </div>
            <small>
              {selected.length
                ? "Saving creates a version with the selected sources."
                : "Add or select a processed document to index."}
            </small>
          </>
        </Builder>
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
              {v.data.config.retrieval} / k={v.data.config.k} ·{" "}
              {v.data.config.backend} · {v.data.config.metric}
            </p>
            {v.error && <p role="alert">{v.error}</p>}
            <div className="row controls">
              <button
                onClick={() => {
                  editCode(null);
                  selectDocs(v.data.documents);
                  N(v.name);
                  C(v.data.config);
                  window.scrollTo(0, 0);
                }}
              >
                Load version
              </button>
              {v.state === "ready" && (
                <>
                  <button
                    onClick={() => {
                      query(v.id);
                      tab("Playground");
                    }}
                  >
                    <Play size={14} /> Query
                  </button>
                  <ExportPipeline version={v} />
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
function ExportPipeline({ version }: { version: Item }) {
  const { base } = useProject();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const choices = [
    {
      ext: "py",
      label: "Python script",
      icon: FileCode2,
      detail: "Run the full pipeline from your terminal with uv.",
    },
    {
      ext: "ipynb",
      label: "Jupyter notebook",
      icon: Notebook,
      detail:
        "Step through parsing, embeddings and retrieval in editable cells.",
    },
    {
      ext: "zip",
      label: "FastAPI project",
      icon: Package,
      detail: "Serve the pipeline with Python or Docker.",
    },
  ];
  async function get(ext: string) {
    setPending(true);
    setError("");
    try {
      const blob = await api<Blob>(
        base + "/export/" + version.id + "?format=" + ext,
      );
      download("qelvo-v" + version.data.version + "." + ext, blob);
      ref.current?.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          setError("");
          ref.current?.showModal();
        }}
      >
        <Download size={15} />
        Export
      </button>
      <dialog aria-label="Export pipeline" className="exportDialog" ref={ref}>
        <div className="row">
          <h3>Export pipeline</h3>
          <span className="spacer" />
          <button
            aria-label="Close export"
            onClick={() => ref.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        <p>
          {title(version)} · {version.data.config.model} ·{" "}
          {version.data.config.retrieval}
        </p>
        {choices.map(({ ext, label, detail, icon: Icon }) => (
          <button
            disabled={pending}
            className="exportChoice"
            key={ext}
            onClick={() => get(ext)}
          >
            <Icon size={22} />
            <span>
              {label}
              <small>{detail}</small>
            </span>
            <code>.{ext}</code>
          </button>
        ))}
        <p>
          Includes configuration, prompt and source filenames. Supply the
          original files and any provider key locally. Model weights download on
          first use.
        </p>
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
export function Playground({ save }: { save: (q: string, d: string) => void }) {
  const { pipes, base, tab, busy, act, queryVersion } = useProject(),
    [q, Q] = useState(""),
    [ids, I] = useState(
      queryVersion
        ? [queryVersion]
        : pipes
            .filter((p) => p.data.config.provider === "Extractive")
            .slice(0, 2)
            .map((p) => p.id),
    ),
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
                disabled={busy || (!ids.includes(p.id) && ids.length >= 4)}
                checked={ids.includes(p.id)}
                onChange={(e) => {
                  R([]);
                  I(
                    e.target.checked
                      ? [...ids, p.id].slice(0, 4)
                      : ids.filter((i) => i !== p.id),
                  );
                }}
              />
              {title(p)} · {p.data.config.provider}
            </label>
          ))}
        </div>
        {ids.length > 1 && (
          <Differences
            choices={ids.flatMap((id) => pipes.filter((p) => p.id === id))}
          />
        )}
        {pipes.some(
          (p) => ids.includes(p.id) && p.data.config.provider !== "Extractive",
        ) && (
          <p role="alert">
            Running this query sends the question and retrieved text to the
            selected providers. Provider charges may apply.
          </p>
        )}
        <form
          className="row controls"
          onSubmit={(e) => {
            e.preventDefault();
            R([]);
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
            disabled={busy}
            onChange={(e) => {
              R([]);
              Q(e.target.value);
            }}
          />
          <button className="primary" disabled={!ids.length || busy}>
            Run query
          </button>
        </form>
      </div>
      {results.length > 0 && (
        <button
          onClick={() =>
            download(
              "comparison.json",
              results.map((result) => ({
                ...result,
                version: pipes.find((p) => p.id === result.id)?.data,
              })),
            )
          }
        >
          Export comparison
        </button>
      )}
      <div className="pair">
        {results.map(({ id, r, error }) => (
          <div key={id} className="panel">
            {pipes
              .filter((p) => p.id === id)
              .map((p) => (
                <div key={p.id}>
                  <h3>{title(p)}</h3>
                  <small>
                    {p.data.config.chunk} {p.data.config.size} /{" "}
                    {p.data.config.overlap} · {p.data.config.model} ·{" "}
                    {p.data.config.backend} · {p.data.config.metric} ·{" "}
                    {p.data.config.retrieval} · K {p.data.config.k}
                  </small>
                </div>
              ))}
            {error && <p role="alert">{error}</p>}
            {r && (
              <>
                <small>
                  {r.latency_ms.toFixed(2)} ms · {r.context_tokens} context
                  tokens{" "}
                  {r.usage?.total_tokens
                    ? " · " + r.usage.total_tokens + " provider tokens"
                    : ""}
                </small>
                <p className="queryAnswer">{r.answer}</p>
                {r.sources.map((s, i) => (
                  <details key={i} open={i === 0}>
                    <summary>
                      [{i + 1}] {s.name} ·{" "}
                      {s.heading?.replace(/^#+\s*/, "") || "p. " + s.page} ·{" "}
                      {s.score.toFixed(3)}
                    </summary>
                    <pre>{s.text}</pre>
                  </details>
                ))}
                <Trace result={r} />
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

function Differences({ choices }: { choices: Item[] }) {
  const { docs } = useProject();
  if (choices.length < 2) return null;
  const configs = choices.map((p) => p.data.config);
  const fields = (Object.keys(configs[0]) as (keyof Config)[]).filter((key) =>
    configs.some((c) => c[key] !== configs[0][key]),
  );
  const differentFiles = choices.some(
    (p) => p.data.documents.join() !== choices[0].data.documents.join(),
  );
  return (
    <>
      {differentFiles && (
        <p className="advice">
          These versions use different source snapshots. Check the files before
          comparing answer quality.
        </p>
      )}
      <details
        className="versionDiff"
        open={fields.length > 0 && fields.length <= 5}
      >
        <summary>
          Compare settings · {fields.length}{" "}
          {fields.length === 1 ? "difference" : "differences"}
        </summary>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Setting</th>
                {choices.map((p) => (
                  <th key={p.id}>{title(p)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <tr key={field}>
                  <th>{field.replaceAll("_", " ")}</th>
                  {choices.map((p) => (
                    <td key={p.id}>{String(p.data.config[field]) || "—"}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <th>Sources</th>
                {choices.map((p) => (
                  <td key={p.id}>
                    {p.data.documents
                      .map((id) => {
                        const doc = docs.find((d) => d.id === id);
                        return doc ? title(doc) : "Unavailable";
                      })
                      .join(", ")}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Trace({ result: r }: { result: Result }) {
  const other = Math.max(
    0,
    r.latency_ms - r.retrieval_ms - r.rerank_ms - (r.generation_ms || 0),
  );
  const stages = [
    { name: "Search", ms: r.retrieval_ms },
    { name: "Rerank", ms: r.rerank_ms },
    { name: "Context & extraction", ms: other },
    ...(r.generation_ms === undefined
      ? []
      : [{ name: "Provider", ms: r.generation_ms }]),
  ];
  return (
    <details className="traceView">
      <summary>Retrieval trace</summary>
      <h4>Execution time</h4>
      <div className="timingBar" aria-hidden="true">
        {stages.map((s) => (
          <i key={s.name} style={{ flexGrow: s.ms }} />
        ))}
      </div>
      <div className="timeLegend">
        {stages.map((s) => (
          <span key={s.name}>
            <i />
            {s.name} · {s.ms.toFixed(2)} ms
          </span>
        ))}
      </div>
      <h4>Search passes</h4>
      {r.passes.map((p, i) => (
        <div key={i} className="pass">
          <small>
            {i + 1} · {p.strategy} · best score {p.best.toFixed(3)}
          </small>
          <p>{p.query}</p>
        </div>
      ))}
      <h4>Ranked chunks</h4>
      {r.trace.length ? (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Source</th>
                <th>Score</th>
                <th>Context</th>
              </tr>
            </thead>
            <tbody>
              {r.trace.map((t) => (
                <tr key={t.rank}>
                  <td>
                    {t.initial === t.rank ? t.rank : t.initial + " → " + t.rank}
                  </td>
                  <td title={t.name}>
                    #{t.index + 1} · {t.name} · p. {t.page}
                  </td>
                  <td>
                    {t.score.toFixed(3)}
                    {t.cross_score != null && (
                      <small> · cross {t.cross_score.toFixed(2)}</small>
                    )}
                  </td>
                  <td>{t.selected ? "Included" : "Skipped"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No chunks passed the active filter and score threshold.</p>
      )}
      <details>
        <summary>Raw trace</summary>
        <pre>
          {JSON.stringify(
            { passes: r.passes, candidates: r.trace, usage: r.usage },
            null,
            2,
          )}
        </pre>
      </details>
    </details>
  );
}
