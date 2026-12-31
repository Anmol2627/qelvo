import { useRef, useState, type ReactNode } from "react";
import {
  Boxes,
  Code2,
  Columns3,
  Files,
  Focus,
  Layers3,
  Maximize2,
  Minus,
  Plus,
  ScanSearch,
  Sparkles,
  Workflow,
} from "lucide-react";
import { api, settings, type Hit } from "./client";
import { useProject, matchesStudy, type Item, title } from "./project";
import "./builder.css";
import { FlowEditor } from "./FlowEditor";

export function activeDocs(docs: Item[], selection: string[] | null) {
  const ready = docs.filter((d) => d.state === "ready");
  if (selection)
    return selection.flatMap((id) => ready.filter((d) => d.id === id));
  return ready
    .filter((d, i) => ready.findIndex((v) => v.name === d.name) === i)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function Sources({
  selected,
  locked,
}: {
  selected: Item[];
  locked: boolean;
}) {
  const { docs, items, selection, selectDocs, tab, config, setConfig } =
    useProject();
  const ids = selected.map((d) => d.id);
  const study = items.find(
    (row) =>
      matchesStudy(row, ids) && row.state === "ready" && row.data.best != null,
  );
  const objective = study?.data.settings.objective || "mrr";
  const measured =
    study && study.data.best != null
      ? study.data.trials[study.data.best]
      : undefined;
  const profiles = selected.map((d) => d.data.profile);
  const tokens = profiles.reduce((n, p) => n + Number(p.tokens), 0);
  const structured = profiles.some(
    (p) => Number(p.headings) || Number(p.tables),
  );
  const long = tokens > 20000;
  const size = long ? 224 : structured ? 96 : 144;
  const overlap = structured ? 8 : 16;
  const model = long ? "BGE" : "MiniLM";
  const chunk = structured ? "structure" : "recursive";
  function update(next: string[] | null) {
    selectDocs(next);
    if (
      config.source &&
      !activeDocs(docs, next).some((d) => d.name === config.source)
    )
      setConfig({ ...config, source: "" });
  }
  return (
    <div className="sourcesbar">
      <details open={docs.length > 1 && docs.length <= 4}>
        <summary>
          <Files size={16} />
          {selected.length} {selected.length === 1 ? "source" : "sources"} ·{" "}
          {tokens.toLocaleString()} tokens ·{" "}
          {selection ? "Pinned versions" : "Latest versions"}
        </summary>
        <p>
          Choose one version per file. Each saved pipeline keeps its own
          snapshot.
        </p>
        {docs
          .filter((d) => d.state === "ready")
          .map((d) => (
            <label className="check" key={d.id}>
              <input
                type="checkbox"
                checked={selected.some((s) => s.id === d.id)}
                onChange={(e) =>
                  update([
                    ...selected
                      .filter((s) => s.name !== d.name)
                      .map((s) => s.id),
                    ...(e.target.checked ? [d.id] : []),
                  ])
                }
              />
              {title(d)}
            </label>
          ))}
        <div className="row controls">
          <button onClick={() => update(null)}>Use latest versions</button>
          <button onClick={() => tab("Knowledge")}>Manage sources</button>
        </div>
      </details>
      {selection && selection.length !== selected.length && (
        <p role="alert">
          A selected file is unavailable. Choose sources again.
        </p>
      )}
      {!!selected.length && !locked && (
        <details className="recommend">
          <summary>
            <Sparkles size={16} />
            Suggested settings
          </summary>
          {measured ? (
            <>
              <p>
                <strong>
                  Autopilot · {measured.metrics[objective].toFixed(3)}{" "}
                  {objective.toUpperCase()}
                </strong>{" "}
                on synthetic searches from{" "}
                {selected.length === 1
                  ? title(selected[0])
                  : selected.length + " files"}
                .
              </p>
              <p>
                {measured.config.chunk} · {measured.config.size} tokens ·{" "}
                {measured.config.model} · {measured.config.retrieval} · Top{" "}
                {measured.config.k}
              </p>
              <small>
                Load the winning configuration into this draft. Validate with
                your own questions before publishing.
              </small>
              <button
                onClick={() => {
                  selectDocs(ids);
                  setConfig(measured.config);
                }}
              >
                Apply suggestion
              </button>
            </>
          ) : (
            <>
              <p>
                {structured
                  ? "Headings or tables detected. Keep related lines together with structure-aware splitting."
                  : "For continuous prose, try recursive splitting to preserve paragraphs and sentences."}{" "}
                {long
                  ? "Use longer chunks to limit index size and test BGE for passage retrieval."
                  : "Start with MiniLM for a compact baseline and compare it with BGE in Lab."}
              </p>
              <p>
                <strong>
                  {chunk} · {size} tokens · {overlap} overlap · {model}
                </strong>
              </p>
              <small>
                Starting values based on text structure and length. Validate
                them with labeled questions.
              </small>
              <button
                onClick={() =>
                  setConfig({ ...config, chunk, size, overlap, model })
                }
              >
                Apply suggestion
              </button>{" "}
              <button onClick={() => tab("Knowledge")}>
                Test files with Autopilot
              </button>
            </>
          )}
        </details>
      )}
    </div>
  );
}

const layout = [10, 36.66, 63.33, 90].map((x, i) => ({
  x,
  y: i % 2 ? 39 : 61,
}));
const stages = ["Chunking", "Embedding", "Retrieval", "Generation"];
const icons = [Columns3, Boxes, ScanSearch, Layers3];

export function StageGlyph({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 128 36"
      aria-hidden="true"
      className="stageGlyph"
      fill="currentColor"
    >
      {index === 0 &&
        [0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${i * 44} 2)`}>
            <rect
              width="38"
              height="32"
              rx="4"
              opacity=".15"
              stroke="currentColor"
            />
            {[0, 1, 2, 3].map((j) => (
              <rect
                key={j}
                x="5"
                y={6 + j * 6}
                width={[26, 18, 25, 13][(i + j) % 4]}
                height="2.6"
                rx="1"
                opacity={1 - j * 0.15}
              />
            ))}
          </g>
        ))}
      {index === 1 &&
        Array.from({ length: 16 }, (_, i) =>
          Array.from({ length: 5 }, (_, j) => (
            <circle
              key={i * 5 + j}
              cx={4 + i * 8}
              cy={4 + j * 7}
              r={0.9 + Math.cos(i * 0.6 + j * 1.1) ** 2 * 1.7}
              opacity={0.22 + Math.sin(i * 0.65 - j * 0.6) ** 2 * 0.78}
            />
          )),
        )}
      {index === 2 &&
        [120, 86, 59, 34].map((w, i) => (
          <g key={i} transform={`translate(0 ${3 + i * 9})`}>
            <rect width="128" height="4" rx="2" opacity=".12" />
            <rect width={w} height="4" rx="2" opacity={1 - i * 0.19} />
          </g>
        ))}
      {index === 3 && (
        <g>
          <path
            d="M3 5H124 M3 17H98 M3 29H67"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            opacity=".68"
          />
          <rect x="73" y="23" width="7" height="12" rx="1" />
        </g>
      )}
    </svg>
  );
}

function Canvas({
  stage,
  select,
}: {
  stage: number;
  select: (n: number) => void;
}) {
  const { config: c } = useProject();
  const [nodes, move] = useState(layout);
  const [scale, zoom] = useState(1);
  const dragging = useRef<{ i: number; x: number; y: number } | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const values = [c.chunk, c.model, c.retrieval, c.provider];
  const captions = [
    c.size + " tokens · " + c.overlap + " overlap",
    (c.backend === "faiss" ? "FAISS" : "NumPy") + " · " + c.metric,
    "Top " +
      c.k +
      " · " +
      (c.cross_depth
        ? "rerank " + c.cross_depth
        : c.transform === "none"
          ? c.mode
          : c.transform),
    c.llm || "Local · cited",
  ];
  return (
    <div className="mapFrame">
      <div className="canvasbox">
        <div
          className="canvas"
          ref={holder}
          style={{ width: scale * 100 + "%" }}
          onPointerMove={(e) => {
            const drag = dragging.current;
            if (!drag || !holder.current) return;
            const { width, height } = holder.current.getBoundingClientRect();
            const x = Math.min(
              90,
              Math.max(10, drag.x + (100 * e.clientX) / width),
            );
            const y = Math.min(
              68,
              Math.max(32, drag.y + (100 * e.clientY) / height),
            );
            move((prev) => prev.map((p, i) => (i === drag.i ? { x, y } : p)));
          }}
          onLostPointerCapture={() => {
            dragging.current = null;
          }}
        >
          <svg
            viewBox="0 0 1000 180"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {nodes.slice(1).map(({ x, y }, i) => {
              const a = nodes[i];
              const mx = 5 * (a.x + x);
              return (
                <g key={i}>
                  <path
                    d={
                      "M " +
                      a.x * 10 +
                      " " +
                      a.y * 1.8 +
                      " C " +
                      mx +
                      " " +
                      a.y * 1.8 +
                      " " +
                      mx +
                      " " +
                      y * 1.8 +
                      " " +
                      x * 10 +
                      " " +
                      y * 1.8
                    }
                    stroke={
                      i === stage || i + 1 === stage ? "#ff955f" : "#818da5"
                    }
                    strokeWidth="1.6"
                    vectorEffect="non-scaling-stroke"
                    fill="none"
                  />
                  <path
                    d={"M -4 -5 L 2 0 L -4 5"}
                    transform={
                      "translate(" +
                      mx +
                      " " +
                      (a.y + y) * 0.9 +
                      ") rotate(" +
                      (Math.atan2((y - a.y) * 1.8, (x - a.x) * 5) * 180) /
                        Math.PI +
                      ")"
                    }
                    fill="none"
                    stroke={
                      i === stage || i + 1 === stage ? "#ff955f" : "#a1b4ce"
                    }
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </svg>
          {nodes.map(({ x, y }, i) => {
            const Icon = icons[i];
            return (
              <button
                key={i}
                style={{ left: x + "%", top: y + "%" }}
                aria-pressed={stage === i}
                className="stage"
                onPointerDown={(e) => {
                  if (
                    !holder.current ||
                    !e.isPrimary ||
                    e.button !== 0 ||
                    window.innerWidth < 901
                  )
                    return;
                  const { width, height } =
                    holder.current.getBoundingClientRect();
                  dragging.current = {
                    i,
                    x: x - (100 * e.clientX) / width,
                    y: y - (100 * e.clientY) / height,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  select(i);
                }}
                onClick={() => select(i)}
              >
                <span>
                  <Icon size={15} /> {stages[i]}
                  <em aria-hidden="true">0{i + 1}</em>
                </span>
                <StageGlyph index={i} />
                <strong>{values[i]}</strong>
                <small>{captions[i]}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="canvasTools row">
        <small>Select a stage to edit it. Drag to arrange the view.</small>
        <span className="spacer" />
        <button
          aria-label="Zoom out"
          disabled={scale <= 1}
          onClick={() => zoom(scale - 0.25)}
        >
          <Minus size={15} />
        </button>
        <small>{scale * 100}%</small>
        <button
          aria-label="Zoom in"
          disabled={scale >= 2}
          onClick={() => zoom(scale + 0.25)}
        >
          <Plus size={15} />
        </button>
        <button
          aria-label="Reset layout"
          onClick={() => {
            move(layout);
            zoom(1);
          }}
        >
          <Focus size={15} />
        </button>
      </div>
    </div>
  );
}

export function Builder({
  children,
  stage,
  select,
  code,
  edit,
  validate,
}: {
  stage: number;
  select: (n: number) => void;
  code: string | null;
  edit: (s: string | null) => void;
  validate: (s: string) => Promise<void>;
  children: ReactNode;
}) {
  const { config, act, busy, docs, selection, items, setConfig } = useProject();
  const [expanded, expand] = useState(false);
  const selected = activeDocs(docs, selection);
  const original = JSON.stringify(config, null, 2);
  function discard() {
    if (code === original || confirm("Discard unapplied edits?")) edit(null);
  }
  if (expanded)
    return (
      <FlowEditor
        stage={stage}
        select={select}
        close={() => expand(false)}
        selected={selected}
      >
        {children}
      </FlowEditor>
    );
  return (
    <>
      <Sources selected={selected} locked={code !== null} />
      <div className="row builderbar">
        <h3>Pipeline editor</h3>
        <span className="spacer" />
        {code === null && (
          <button
            className="openFlow"
            aria-label="Expand canvas"
            onClick={() => {
              const provider = items.find(
                (item) => item.kind === "provider" && item.data.models.length,
              );
              if (config === settings.config && provider)
                setConfig({
                  ...config,
                  provider: provider.name,
                  llm: provider.data.models[0],
                });
              expand(true);
            }}
          >
            <Maximize2 size={15} />
            Open canvas
          </button>
        )}
        <div className="switch">
          <button
            aria-pressed={code === null}
            onClick={() => {
              if (code !== null) discard();
            }}
          >
            <Workflow size={15} />
            Visual
          </button>
          <button
            aria-pressed={code !== null}
            onClick={() => {
              if (code === null) edit(original);
            }}
          >
            <Code2 size={15} />
            JSON
          </button>
        </div>
      </div>
      {code === null ? (
        <>
          <Canvas stage={stage} select={select} />
          {children}
        </>
      ) : (
        <>
          <label>
            Pipeline JSON
            <textarea
              className="codeInput"
              spellCheck={false}
              rows={16}
              value={code}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <div className="row controls actionsbar">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act(() => validate(code), "Configuration validated and applied")
              }
            >
              Validate & apply
            </button>
            <button disabled={busy} onClick={discard}>
              Discard changes
            </button>
            <small>
              Apply before saving. Connect credentials separately in Settings.
            </small>
          </div>
        </>
      )}
    </>
  );
}

export function Preview({ docs }: { docs: Item[] }) {
  const { base, config, act, busy } = useProject();
  const [id, setId] = useState(docs[0].id);
  const [selected, select] = useState(0);
  const [result, show] = useState<{
    chunks: Hit[];
    truncated: boolean;
    key: string;
  }>();
  const key = JSON.stringify([
    id,
    config.chunk,
    config.model,
    config.size,
    config.overlap,
    config.semantic,
  ]);
  const current = result?.key === key ? result : undefined;
  const chunk = current?.chunks[selected];
  return (
    <div className="preview">
      <div className="row controls">
        <select
          aria-label="Preview source"
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {title(d)}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          onClick={() =>
            act(async () => {
              const data = await api<{ chunks: Hit[]; truncated: boolean }>(
                base + "/preview/" + id,
                config,
              );
              select(0);
              show({ ...data, key });
            })
          }
        >
          <ScanSearch size={15} />
          Preview chunks
        </button>
        <small>No index is saved</small>
      </div>
      {current && (
        <>
          <p>
            {current.chunks.length} chunks ·{" "}
            {current.truncated
              ? "Sample of the first 6,000 characters or 64 sections"
              : "Full document"}{" "}
            · highlighted text overlaps the previous chunk
          </p>
          <div className="chunkbars">
            {current.chunks.map((c, i) => (
              <button
                key={i}
                aria-label={"Preview chunk " + (i + 1)}
                aria-pressed={selected === i}
                style={{ height: Math.max(10, (c.tokens / config.size) * 64) }}
                title={"Chunk " + (i + 1) + " · " + c.tokens + " tokens"}
                onClick={() => select(i)}
              />
            ))}
          </div>
          {chunk && (
            <>
              <small>
                #{selected + 1} · page {chunk.page} · {chunk.tokens} tokens ·{" "}
                {chunk.heading}
              </small>
              <pre>
                <mark>{chunk.text.slice(0, chunk.overlap_end)}</mark>
                {chunk.text.slice(chunk.overlap_end)}
              </pre>
            </>
          )}
        </>
      )}
    </div>
  );
}
