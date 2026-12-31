import { useState } from "react";
import { Sparkles, ArrowDown, ScanText } from "lucide-react";
import { api } from "./client";
import { useProject, title, type Example, type Item } from "./project";
import "./assistant.css";

type DraftResult = {
  scanned: number;
  sections: number;
  model: string;
  rows: { example: Example; page: number; heading: string; source: string }[];
};

export function DatasetAssistant({
  rows,
  append,
}: {
  rows: Example[];
  append: (values: Example[]) => void;
}) {
  const { docs, items, tab } = useProject();
  const ready = docs.filter((d) => d.state === "ready");
  const [file, choose] = useState("");
  const doc = ready.find((d) => d.id === file) || ready[0];
  if (!doc) return null;
  const providers = items.filter((i) => i.kind === "provider");
  return (
    <section className="panel assistantPanel">
      <div className="row controls">
        <Sparkles size={19} />
        <h3>Evaluation assistant</h3>
        <span className="spacer" />
        <small>Review before saving</small>
      </div>
      <p>
        Draft questions from different sections of a document. Each answer comes
        with an exact passage to check.
      </p>
      <label>
        Source version
        <select value={doc.id} onChange={(e) => choose(e.target.value)}>
          {ready.map((d) => (
            <option key={d.id} value={d.id}>
              {title(d)}
            </option>
          ))}
        </select>
      </label>
      <div className="topicLine">
        <ScanText size={15} />
        {doc.data.profile.sections} sections ·{" "}
        {Number(doc.data.profile.tokens).toLocaleString()} tokens
        {doc.data.overview?.topics.slice(0, 4).map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <Generate
        key={doc.id}
        doc={doc}
        providers={providers}
        rows={rows}
        append={append}
      />
      {!providers.length && (
        <small>
          For model-written questions, connect your key in{" "}
          <button className="keyLink" onClick={() => tab("Settings")}>
            Settings
          </button>
          .
        </small>
      )}
    </section>
  );
}

function Generate({
  doc,
  providers,
  rows,
  append,
}: {
  doc: Item;
  providers: Item[];
  rows: Example[];
  append: (values: Example[]) => void;
}) {
  const { base } = useProject();
  const [provider, select] = useState(providers[0]?.name || "Local");
  const connection = providers.find((p) => p.name === provider);
  const [model, setModel] = useState("");
  const llm = model || connection?.data.models[0] || "";
  const [count, limit] = useState(6);
  const [busy, wait] = useState(false);
  const [result, show] = useState<DraftResult>();
  const [issue, report] = useState("");
  const [checked, mark] = useState<number[]>([]);
  const [consent, allow] = useState(false);
  async function generate() {
    wait(true);
    report("");
    show(undefined);
    try {
      const draft = await api<DraftResult>(base + "/datasets/draft", {
        document: doc.id,
        count,
        provider,
        model: llm,
        consent,
      });
      show(draft);
      mark(draft.rows.map((_, i) => i));
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
      allow(false);
    }
  }
  const normalized = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();
  const existing = new Set(
    rows.filter((r) => r.question.trim()).map((r) => normalized(r.question)),
  );
  const fresh =
    result?.rows
      .filter(
        (item, i) =>
          checked.includes(i) &&
          !existing.has(normalized(item.example.question)),
      )
      .map((item) => item.example) || [];
  const full =
    rows.filter(
      (r) => r.question.trim() || r.expected || r.evidence || r.relevant.length,
    ).length +
      fresh.length >
    100;
  return (
    <>
      <div className="questionControls">
        <label>
          Question writer
          <select
            disabled={busy}
            value={provider}
            onChange={(e) => {
              select(e.target.value);
              setModel("");
              allow(false);
              show(undefined);
            }}
          >
            <option value="Local">Local templates</option>
            {providers.map((p) => (
              <option key={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        {connection && (
          <label>
            Writing model
            <select
              value={llm}
              disabled={busy}
              onChange={(e) => {
                setModel(e.target.value);
                allow(false);
                show(undefined);
              }}
            >
              {connection.data.models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Max questions
          <input
            type="number"
            min={1}
            max={12}
            disabled={busy}
            value={count}
            onChange={(e) => {
              limit(+e.target.value);
              show(undefined);
              allow(false);
            }}
          />
        </label>
        <button
          className="primary"
          onClick={generate}
          disabled={
            busy ||
            !Number.isInteger(count) ||
            count < 1 ||
            count > 12 ||
            (provider !== "Local" && (!consent || !llm))
          }
        >
          <Sparkles size={15} />
          {busy ? "Analyzing…" : "Generate questions"}
        </button>
      </div>
      {connection ? (
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(e) => allow(e.target.checked)}
          />
          Send up to {count} passages to {provider} in one request. Provider
          charges may apply.
        </label>
      ) : (
        <small>
          Local MiniLM selects diverse passages. English templates draft the
          questions. No provider calls.{" "}
        </small>
      )}
      {issue && <p role="alert">{issue}</p>}
      {result && (
        <div className="generated">
          <div className="row controls">
            <strong>{result.rows.length} draft questions</strong>
            <span className="spacer" />
            <small>
              {result.scanned} candidate passages · {result.sections} sections
              sampled
            </small>
          </div>
          {connection && result.rows.some((r) => r.source === "Local") && (
            <p>
              Some model answers failed the quote or format checks. Those rows
              use local templates.
            </p>
          )}
          {result.rows.map(({ example, page, source, heading }, i) => (
            <div key={i} className="questionDraft">
              <label className="check">
                <input
                  type="checkbox"
                  checked={checked.includes(i)}
                  onChange={(e) =>
                    mark(
                      e.target.checked
                        ? [...checked, i]
                        : checked.filter((n) => n !== i),
                    )
                  }
                />
                {example.question}
              </label>
              <small>
                {source} · p. {page}
                {heading ? " · " + heading : ""}
              </small>
              <p>{example.expected}</p>
              {example.expected !== example.evidence && (
                <details open={i === 0}>
                  <summary>Source passage</summary>
                  <p>{example.evidence}</p>
                </details>
              )}
            </div>
          ))}
          <div className="row controls">
            <button
              disabled={!fresh.length || full}
              onClick={() => append(fresh)}
            >
              Add {fresh.length} to draft <ArrowDown size={14} />
            </button>
            <small>
              {full
                ? "Limit the draft to 100 questions."
                : "Duplicates skipped. Edit questions and splits below."}
            </small>
          </div>
        </div>
      )}
    </>
  );
}
