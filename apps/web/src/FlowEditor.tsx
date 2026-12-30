import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Boxes,
  Columns3,
  Files,
  Focus,
  Layers3,
  MessageSquare,
  Minus,
  Plus,
  Play,
  ScanSearch,
  Workflow,
  X,
} from "lucide-react";
import { api, type Result } from "./client";
import { useProject, type Item } from "./project";
import { Sources, StageGlyph } from "./Builder";
import "./flow.css";

const layout = [
  { x: 450, y: 126 },
  { x: 760, y: 126 },
  { x: 450, y: 366 },
  { x: 760, y: 366 },
  { x: 140, y: 126 },
  { x: 140, y: 366 },
];
const links = [
  [4, 0],
  [0, 1],
  [1, 2],
  [5, 2],
  [2, 3],
];
const icons = [Columns3, Boxes, ScanSearch, Layers3, Files, MessageSquare];
const labels = [
  "Chunking",
  "Embedding",
  "Retrieval",
  "Generation",
  "Documents",
  "Question",
];
const tones = [
  "#ff985d",
  "#b89aff",
  "#62beff",
  "#61dfb9",
  "#f3cb6a",
  "#fa91ba",
];
type Preview = Result & { chunk_count: number; index_ms: number };

export function FlowEditor({
  stage,
  select,
  selected,
  close,
  children,
}: {
  stage: number;
  select: (n: number) => void;
  selected: Item[];
  close: () => void;
  children: ReactNode;
}) {
  const {
    config: c,
    base,
    error,
    note,
    busy,
    selection,
    items,
    setConfig,
  } = useProject();
  const connected = items.filter((i) => i.kind === "provider");
  const external = c.provider !== "Extractive";
  const models = connected.flatMap((p) =>
    p.data.models.map((llm) => ({ provider: p.name, llm })),
  );
  const modelIndex = models.findIndex(
    (m) => m.provider === c.provider && m.llm === c.llm,
  );
  const available = !external || modelIndex !== -1;
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const [nodes, move] = useState(layout);
  const [scale, zoom] = useState(1);
  const [fit, resize] = useState(1);
  const [pan, shift] = useState({ x: 0, y: 0 });
  const [active, focus] = useState(stage);
  const [query, ask] = useState("");
  const [preview, show] = useState<{ key: string; result: Preview }>();
  const [testing, test] = useState(false);
  const [issue, report] = useState("");
  const documents = selected.map((d) => d.id);
  const key = JSON.stringify([documents, c, query]);
  const current = preview?.key === key ? preview.result : undefined;
  const tokens = selected.reduce(
    (sum, d) => sum + Number(d.data.profile.tokens),
    0,
  );
  const drag = useRef<{
    i: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const ratio = scale * fit;
  const count = selected.length;
  const valid = count > 0 && (!selection || selection.length === count);
  const [answer, openAnswer] = useState(false);
  useEffect(() => {
    const el = dialog.current!,
      area = viewport.current!;
    el.showModal();
    const observer = new ResizeObserver(([entry]) =>
      resize(
        Math.max(
          0.32,
          Math.min(
            1.4,
            entry.contentRect.width / 900,
            entry.contentRect.height / 490,
          ),
        ),
      ),
    );
    observer.observe(area);
    return () => {
      observer.disconnect();
      el.close();
    };
  }, []);
  function choose(i: number) {
    if (inspector.current) inspector.current.scrollTop = 0;
    focus(i);
    openAnswer(false);
    if (i < 4) select(i);
  }
  const values = [
    c.chunk,
    c.model,
    c.retrieval,
    c.provider,
    count + " " + (count === 1 ? "file" : "files"),
    query || "Ask a question",
  ];
  const captions = [
    current
      ? current.chunk_count + " chunks"
      : c.size + " tokens · " + c.overlap + " overlap",
    c.backend + " · 384 dims",
    "Top " + c.k + " · " + c.mode,
    current
      ? current.context_tokens + " context tokens"
      : c.llm || "Cited answer",
    tokens.toLocaleString() + " tokens",
    c.transform === "none" ? "Original query" : c.transform,
  ];
  async function run() {
    test(true);
    report("");
    show(undefined);
    try {
      const result = await api<Preview>(base + "/try", {
        config: c,
        consent: external,
        documents,
        query,
      });
      show({ key, result });
      openAnswer(true);
      if (inspector.current) inspector.current.scrollTop = 0;
    } catch (e) {
      report((e as Error).message);
    } finally {
      test(false);
    }
  }
  return (
    <dialog
      className="flowEditor"
      ref={dialog}
      aria-label="Pipeline canvas"
      onCancel={close}
    >
      <div className="flowTop row">
        <img src="/q.svg" alt="Qelvo" width="29" />
        <strong>Pipeline canvas</strong>
        <span className="flowTag">Draft</span>
        <small>Changes carry over to Studio</small>
        <span className="spacer" />
        <button aria-label="Exit fullscreen" onClick={close}>
          <X size={16} />
          Done
        </button>
      </div>
      <div className="flowBody">
        <div className="flowLeft">
          <div
            className="flowView canvasbox"
            ref={viewport}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              const target = (e.target as Element).closest<HTMLButtonElement>(
                "button",
              );
              if (target && !target.dataset.node) return;
              const i = target ? Number(target.dataset.node) : -1;
              const pos = nodes[i] || pan;
              if (i >= 0) choose(i);
              drag.current = {
                i,
                x: e.clientX,
                y: e.clientY,
                left: pos.x,
                top: pos.y,
              };
              (target || e.currentTarget).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !e.isPrimary) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (d.i < 0) shift({ x: d.left + dx, y: d.top + dy });
              else
                move((old) =>
                  old.map((p, i) =>
                    i === d.i
                      ? {
                          x: Math.max(108, Math.min(792, d.left + dx / ratio)),
                          y: Math.max(86, Math.min(404, d.top + dy / ratio)),
                        }
                      : p,
                  ),
                );
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <div className="flowControls row">
              <button
                aria-label="Zoom out"
                disabled={scale <= 0.5}
                onClick={() => zoom(scale - 0.25)}
              >
                <Minus size={16} />
              </button>
              <small>{Math.round(scale * 100)}%</small>
              <button
                aria-label="Zoom in"
                disabled={scale >= 2}
                onClick={() => zoom(scale + 0.25)}
              >
                <Plus size={16} />
              </button>
              <button
                aria-label="Fit and reset"
                title="Fit and reset"
                onClick={() => {
                  move(layout);
                  zoom(1);
                  shift({ x: 0, y: 0 });
                }}
              >
                <Focus size={16} />
              </button>
            </div>
            <div
              className={"flowScene" + (testing ? " testing" : "")}
              style={{
                transform: `translate(${pan.x}px,${pan.y}px) scale(${ratio})`,
              }}
            >
              <svg viewBox="0 0 900 490" aria-hidden="true">
                {links.map(([a, b]) => {
                  const from = nodes[a],
                    to = nodes[b],
                    vertical = a === 1;
                  const x = from.x + (vertical ? 0 : 105),
                    y = from.y + (vertical ? 80 : 0),
                    u = to.x - (vertical ? 0 : 105),
                    v = to.y - (vertical ? 80 : 0);
                  const midX = (x + u) / 2,
                    midY = (y + v) / 2;
                  const angle =
                    (Math.atan2(
                      vertical ? v - y - 76 : 2 * (v - y),
                      vertical ? 2 * (u - x) : u - x,
                    ) *
                      180) /
                    Math.PI;
                  const metric = current
                    ? [
                        current.chunk_count + " chunks",
                        current.index_ms.toFixed(1) + " ms",
                        current.sources.length + " hits",
                        "",
                        tokens + " tok",
                        current.passes.length +
                          (current.passes.length === 1 ? " pass" : " passes"),
                      ][a]
                    : null;
                  const path = vertical
                    ? `M${x} ${y} C${x} ${midY + 38} ${u} ${midY - 38} ${u} ${v}`
                    : `M${x} ${y} C${midX} ${y} ${midX} ${v} ${u} ${v}`;
                  return (
                    <g key={a} stroke={tones[b]} fill="none">
                      <path
                        d={path}
                        strokeWidth="2"
                        opacity=".8"
                        strokeDasharray="6 5"
                      />
                      <circle cx={x} cy={y} r="5" fill={tones[a]} />
                      <circle cx={u} cy={v} r="5" fill={tones[b]} />
                      <path
                        d="M-4 -5L2 0L-4 5"
                        strokeWidth="2.5"
                        transform={`translate(${midX} ${midY}) rotate(${angle})`}
                      />
                      {metric && (
                        <text
                          x={midX}
                          y={midY - 13}
                          textAnchor="middle"
                          fill="var(--ink)"
                          stroke="none"
                          fontFamily="var(--mono)"
                          fontSize="11"
                        >
                          {metric}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              {nodes.map((p, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={i}
                    data-node={i}
                    className="flowNode"
                    aria-pressed={!answer && i === active}
                    onClick={() => choose(i)}
                    style={
                      {
                        left: p.x,
                        top: p.y,
                        "--tone": tones[i],
                      } as React.CSSProperties
                    }
                  >
                    <span>
                      <Icon size={17} />
                      {labels[i]}
                    </span>
                    {i < 4 ? (
                      <StageGlyph index={i} />
                    ) : (
                      <div className="flowInputGlyph" aria-hidden="true">
                        {i === 4 ? (
                          <Files size={31} />
                        ) : (
                          <MessageSquare size={31} />
                        )}
                      </div>
                    )}
                    <strong title={values[i]}>{values[i]}</strong>
                    <small>{captions[i]}</small>
                  </button>
                );
              })}
            </div>
          </div>
          <form
            className="flowTest"
            onSubmit={(e) => {
              e.preventDefault();
              if (!testing && available && valid && query.trim()) void run();
            }}
          >
            {(connected.length > 0 || external) && (
              <div className="flowModel">
                <label>
                  Answer with
                  <select
                    aria-label="Canvas answer model"
                    disabled={testing}
                    value={available ? modelIndex : -2}
                    onChange={(e) => {
                      const m = models[Number(e.target.value)];
                      setConfig({
                        ...c,
                        provider: m?.provider || "Extractive",
                        llm: m?.llm || "",
                      });
                      report("");
                    }}
                  >
                    <option value={-1}>Local extraction</option>
                    {!available && (
                      <option disabled value={-2}>
                        Reconnect {c.provider} in Settings
                      </option>
                    )}
                    {models.map((m, i) => (
                      <option key={i} value={i}>
                        {m.provider} · {m.llm}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div className="row">
              <input
                aria-label="Test question"
                maxLength={800}
                placeholder="Ask your documents a question"
                value={query}
                onChange={(e) => ask(e.target.value)}
              />
              <button
                className="primary"
                disabled={testing || !query.trim() || !valid || !available}
              >
                <Play size={15} />
                {testing
                  ? "Testing…"
                  : external
                    ? "Ask " + c.provider
                    : "Test draft"}
              </button>
            </div>
            <small>
              {!valid
                ? "Select processed files in the Documents node."
                : external
                  ? "Ask " +
                    c.provider +
                    " sends the prompt, question and retrieved passages to " +
                    c.provider +
                    ". Charges may apply."
                  : "Local extractive preview · up to 12,000 tokens · no provider calls or saved index"}
            </small>
            {issue && <p role="alert">{issue}</p>}
          </form>
        </div>
        <aside className="inspector" ref={inspector}>
          <div className="row inspectorTop">
            <Workflow size={17} />
            <strong>
              {answer && current ? "Test result" : labels[active]}
            </strong>
            <span className="spacer" />
            {current && (
              <button onClick={() => openAnswer(!answer)}>
                {answer ? "Edit stage" : "View result"}
              </button>
            )}
          </div>
          {busy && <small>Working…</small>}
          {error && <p role="alert">{error}</p>}
          {note && !(answer && current) && <p role="status">{note}</p>}
          {answer && current ? (
            <div className="flowResult">
              <span className="flowTag">
                {current.generation_ms != null
                  ? c.provider + " · " + c.llm
                  : external
                    ? "No matching passages · no request sent"
                    : "Local extraction"}
              </span>
              <p>{current.answer}</p>
              <small>
                {current.chunk_count} chunks · {current.index_ms.toFixed(1)} ms
                to index · {current.latency_ms.toFixed(1)} ms to query
                {current.generation_ms != null &&
                  " · " + current.generation_ms.toFixed(1) + " ms generation"}
                {current.usage?.total_tokens
                  ? " · " + current.usage.total_tokens + " provider tokens"
                  : ""}
              </small>
              <h4>{current.sources.length} retrieved passages</h4>
              {current.sources.map((hit, i) => (
                <details key={i} open={i === 0}>
                  <summary>
                    [{i + 1}] {hit.name} · p. {hit.page}
                  </summary>
                  <small>Score {hit.score.toFixed(3)}</small>
                  <p>{hit.text}</p>
                </details>
              ))}
            </div>
          ) : active === 4 ? (
            <>
              <Sources selected={selected} locked={false} />
              <p>
                Choose a file version from the source list. Upload more
                documents in Knowledge.
              </p>
              {selected.map((d) => (
                <div key={d.id} className="flowFile">
                  <strong>{d.name}</strong>
                  <small>
                    v{d.data.version} · {d.data.profile.tokens} tokens
                  </small>
                </div>
              ))}
            </>
          ) : active === 5 ? (
            <>
              <label>
                Question
                <textarea
                  rows={4}
                  value={query}
                  maxLength={800}
                  onChange={(e) => ask(e.target.value)}
                />
              </label>
              <p>
                Run a local test below. Change how this query is transformed in
                Retrieval.
              </p>
              <button onClick={() => choose(2)}>Configure retrieval</button>
            </>
          ) : (
            <div key={stage}>{children}</div>
          )}
        </aside>
      </div>
    </dialog>
  );
}
