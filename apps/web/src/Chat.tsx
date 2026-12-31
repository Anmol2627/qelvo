import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  FileText,
  Flag,
  History,
  MessagesSquare,
  Plus,
  Square,
  ThumbsUp,
  ThumbsDown,
  Trash2,
  X,
} from "lucide-react";
import { api, request } from "./client";
import { title, useProject, type Item } from "./project";
import "./chat.css";

type Source = {
  name: string;
  document: string;
  page: number;
  heading: string;
  text: string;
};
type Turn = {
  question: string;
  answer: string;
  sources: Source[];
  feedback: string;
  search: string;
  summary: string;
  provider: string;
  model: string;
};
type Thread = {
  id: string;
  title: string;
  pipeline: string;
  revision: number;
  updated: number;
};
type Conversation = Thread & { turns: Turn[] };
type EventLine = { delta?: string; error?: string; turn?: Turn; chat?: Thread };

function Passage({ source, close }: { source: Source; close: () => void }) {
  const { base } = useProject();
  const dialog = useRef<HTMLDialogElement>(null);
  const [content, set] = useState<string[]>();
  const [error, fail] = useState("");
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let alive = true;
    api<Item>(base + "/items/" + source.document)
      .then((d) => {
        if (!alive) return;
        const parts = d.data.sections.filter((s) => s.page === source.page);
        const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
        const quote = normalize(source.text);
        const match = parts.find(
          (s) =>
            s.heading === source.heading && normalize(s.text).includes(quote),
        );
        if (!match) {
          fail(
            "The exact passage could not be located. Showing the saved excerpt.",
          );
          return;
        }
        const text = normalize(match.text),
          pos = text.indexOf(quote);
        set([text.slice(0, pos), quote, text.slice(pos + quote.length)]);
      })
      .catch((e) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [source, base]);
  useEffect(() => {
    if (content)
      dialog.current
        ?.querySelector("mark")
        ?.scrollIntoView({ block: "center" });
  }, [content]);
  return (
    <dialog
      className="passage"
      ref={dialog}
      onClose={close}
      aria-label="Source passage"
    >
      <header className="row">
        <BookOpen size={18} />
        <strong>
          {source.name} · p. {source.page}
        </strong>
        <button
          aria-label="Close passage"
          onClick={() => dialog.current?.close()}
        >
          <X size={18} />
        </button>
      </header>
      <article>
        {source.heading && <h3>{source.heading.replace(/^#+\s*/, "")}</h3>}
        {error && <p role="alert">{error}</p>}
        {content ? (
          <p>
            {content[0]}
            <mark>{content[1]}</mark>
            {content[2]}
          </p>
        ) : (
          <p>{source.text}</p>
        )}
      </article>
    </dialog>
  );
}

function Answer({
  turn,
  open,
  rate,
  review,
  disabled,
}: {
  turn: Turn;
  open: (s: Source) => void;
  rate: (value: string) => void;
  review: (q: string, id: string) => void;
  disabled: boolean;
}) {
  const parts = turn.answer.split(/(\[\d+\])/g);
  const cited = parts
    .map((part) =>
      /^\[\d+\]$/.test(part) ? Number(part.slice(1, -1)) - 1 : -1,
    )
    .filter((n) => !!turn.sources[n]);
  const show = [
    ...new Set(cited.length ? cited : turn.sources.map((_, i) => i)),
  ];
  return (
    <article className="chatTurn">
      <div className="chatQuestion">{turn.question}</div>
      <div className="chatBy">
        <MessagesSquare size={16} />{" "}
        {turn.provider === "Extractive"
          ? "Qelvo · Local"
          : turn.provider + " · " + turn.model}
      </div>
      <div className="chatText">
        {parts.map((part, i) => {
          const n = Number(part.slice(1, -1)) - 1;
          return i % 2 === 1 && turn.sources[n] ? (
            <button
              className="cite"
              aria-label={"Open citation " + (n + 1)}
              key={i}
              onClick={() => open(turn.sources[n])}
            >
              {n + 1}
            </button>
          ) : (
            part
          );
        })}
      </div>
      {!!turn.sources.length && (
        <div className="chatSources">
          <small>
            {cited.length
              ? "Cited passages"
              : "Retrieved passages · no linked citation"}
          </small>
          {show.map((i) => (
            <button key={i} onClick={() => open(turn.sources[i])}>
              <FileText size={15} />
              <span>
                {i + 1} · {turn.sources[i].name} · p. {turn.sources[i].page}
              </span>
              <ArrowUpRight size={14} />
            </button>
          ))}
        </div>
      )}
      <div className="turnTools">
        {(
          [
            ["helpful", "Helpful", ThumbsUp],
            ["incorrect", "Incorrect", ThumbsDown],
            ["unsupported", "Unsupported claim", Flag],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            disabled={disabled}
            title={label}
            aria-label={label}
            aria-pressed={turn.feedback === value}
            onClick={() => rate(turn.feedback === value ? "" : value)}
          >
            <Icon size={15} />
          </button>
        ))}
        {turn.feedback && (
          <small>
            {turn.feedback === "unsupported"
              ? "Flagged as unsupported"
              : turn.feedback === "helpful"
                ? "Marked helpful"
                : "Marked incorrect"}
          </small>
        )}
        {!turn.summary && (
          <button
            disabled={disabled}
            onClick={() =>
              review(turn.question, turn.sources[show[0]]?.document || "")
            }
          >
            Review in Lab <ArrowUpRight size={14} />
          </button>
        )}
      </div>
      {turn.search && turn.search !== turn.question && (
        <small>Follow-up search · {turn.search}</small>
      )}
    </article>
  );
}

export function Chat({
  review,
}: {
  review: (question: string, id: string) => void;
}) {
  const { base, pipes, items, docs, queryVersion, tab } = useProject();
  const url = base + "/chats";
  const [history, list] = useState<Thread[]>([]);
  const [chat, set] = useState<Conversation>();
  const [pid, select] = useState(queryVersion || pipes[0]?.id || "");
  const pipe =
    pipes.find((p) => p.id === pid) || (!chat ? pipes[0] : undefined);
  const models = items
    .filter((i) => i.kind === "provider")
    .flatMap((i) =>
      i.data.models.map((model) => ({ provider: i.name, model })),
    );
  const [override, choose] = useState<string>();
  const preferred = pipe?.data.config;
  const modelKey =
    override ??
    (preferred?.provider === "Extractive"
      ? ""
      : preferred?.provider + "/" + preferred?.llm);
  const remote = models.find((m) => m.provider + "/" + m.model === modelKey);
  const [consent, allow] = useState(false),
    [context, remember] = useState(true);
  const [scope, focus] = useState("*");
  const [question, type] = useState(""),
    [partial, stream] = useState(""),
    [pending, asking] = useState("");
  const [source, open] = useState<Source>();
  const [busy, lock] = useState(true),
    [error, fail] = useState("");
  const controller = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const files = docs.filter(
    (d) =>
      pipe?.data.documents.includes(d.id) &&
      (!preferred?.source || preferred.source === d.name),
  );
  const prompts = [
    ...new Set(
      files.flatMap((d) => {
        const headings =
          d.data.overview?.excerpts
            .map((e) => e.heading.replace(/^#+\s*/, ""))
            .filter(Boolean) || [];
        return (headings.length ? headings : [d.data.overview?.topics[0]])
          .filter((t): t is string => !!t)
          .map((t) => "What does the guide say about " + t.toLowerCase() + "?");
      }),
    ),
  ].slice(0, 3);
  useEffect(() => {
    let live = true;
    api<Thread[]>(url)
      .then((rows) => {
        if (live) list(rows);
      })
      .catch((e) => {
        if (live) fail(e.message);
      })
      .finally(() => {
        if (live) lock(false);
      });
    return () => {
      live = false;
      controller.current?.abort();
    };
  }, [url]);
  useEffect(() => {
    const node = transcript.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chat?.turns.length, chat?.id, pending, partial]);
  function reset(id: string, thread?: Conversation) {
    set(thread);
    select(id);
    type("");
    fail("");
    choose(undefined);
    allow(false);
    remember(true);
    focus("*");
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(
        (e as Error).name === "AbortError"
          ? "Stopped. Reopen history to check for a completed answer."
          : (e as Error).message,
      );
    } finally {
      lock(false);
      asking("");
      stream("");
      controller.current = null;
    }
  }
  function update(row: Thread, turns: Turn[]) {
    list((old) => [row, ...old.filter((t) => t.id !== row.id)]);
    set({ ...row, turns });
  }
  const blocked = busy || !!(modelKey && (!remote || !consent));
  function send(summary = false) {
    if (!pipe || blocked || (!summary && !question.trim())) return;
    run(async () => {
      asking(summary ? "Summarizing selected excerpts…" : question.trim());
      controller.current = new AbortController();
      const res = await request(
        url + "/ask",
        {
          pipeline: pipe.id,
          thread: chat?.id || "",
          revision: chat?.revision || 0,
          question: summary ? "" : question.trim(),
          summary: summary ? scope : "",
          context,
          consent,
          ...remote,
        },
        "POST",
        controller.current.signal,
      );
      if (!res.body) throw Error("No response stream.");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done)
          throw Error("Connection lost. Check history before retrying.");
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const event: EventLine = JSON.parse(line);
          if (event.error) throw Error(event.error);
          if (event.delta) stream((prev) => prev + event.delta);
          if (event.chat && event.turn) {
            update(event.chat, [...(chat?.turns || []), event.turn]);
            if (!summary) type("");
            return;
          }
        }
      }
    });
  }
  if (!pipe)
    return (
      <section className="panel">
        <h3>Start with a search pipeline</h3>
        <p>
          Upload documents and save Autopilot’s recommendation to chat with your
          files.
        </p>
        <button className="primary" onClick={() => tab("Knowledge")}>
          Open Knowledge
        </button>
      </section>
    );
  return (
    <div className="chatShell panel">
      <div className="chatBar">
        <div className="row">
          <History size={17} />
          <select
            aria-label="Chat history"
            disabled={busy}
            value={chat?.id || ""}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) {
                reset(pipe.id);
                return;
              }
              run(async () => {
                const row = await api<Conversation>(url + "/" + id);
                reset(row.pipeline, row);
              });
            }}
          >
            <option value="">Private history ({history.length})</option>
            {history.map((h) => (
              <option key={h.id} value={h.id}>
                {h.title}
              </option>
            ))}
          </select>
        </div>
        <button disabled={busy} onClick={() => reset(pipe.id)}>
          <Plus size={16} /> New chat
        </button>
        {chat && (
          <button
            disabled={busy}
            aria-label="Delete chat"
            onClick={() => {
              if (confirm("Delete this chat and its feedback?"))
                run(async () => {
                  await api(url + "/" + chat.id, undefined, "DELETE");
                  list((old) => old.filter((t) => t.id !== chat.id));
                  reset(pipe.id);
                });
            }}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <div className="chatSettings">
        <label>
          Pipeline · {files.length} {files.length === 1 ? "file" : "files"}
          <select
            aria-label="Chat pipeline"
            value={pipe.id}
            disabled={busy || !!chat}
            onChange={(e) => reset(e.target.value)}
          >
            {pipes.map((p) => (
              <option value={p.id} key={p.id}>
                {title(p)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Answer model
          <select
            aria-label="Chat answer model"
            disabled={busy}
            value={modelKey}
            onChange={(e) => {
              choose(e.target.value);
              allow(false);
            }}
          >
            <option value="">Local · excerpts</option>
            {modelKey && !remote && (
              <option value={modelKey}>Disconnected · {modelKey}</option>
            )}
            {models.map((m) => (
              <option
                key={m.provider + "/" + m.model}
                value={m.provider + "/" + m.model}
              >
                {m.provider} · {m.model}
              </option>
            ))}
          </select>
        </label>
      </div>
      {remote && (
        <label className="check">
          <input
            type="checkbox"
            disabled={busy}
            checked={consent}
            onChange={(e) => allow(e.target.checked)}
          />
          Allow {remote.provider} to receive questions, excerpts and up to three
          recent turns when context is on. Charges may apply.
        </label>
      )}
      <div className="conversation" ref={transcript}>
        {!chat && !pending && (
          <section className="chatIntro">
            <MessagesSquare size={28} />
            <h3>What would you like to know?</h3>
            <p>
              Ask about{" "}
              {files.length === 1
                ? files[0].name
                : "your " + files.length + " files"}
              . Select a citation to read the passage in context.
            </p>
            {prompts.map((q) => (
              <button
                key={q}
                disabled={busy}
                onClick={() => {
                  type(q);
                  editor.current?.focus();
                }}
              >
                <span>{q}</span>
                <ArrowUpRight size={16} />
              </button>
            ))}
          </section>
        )}
        {chat?.turns.map((turn, i) => (
          <Answer
            key={i}
            turn={turn}
            open={open}
            disabled={busy}
            review={review}
            rate={(feedback) =>
              run(async () => {
                const row = await api<Thread>(
                  url + "/" + chat.id + "/feedback",
                  { revision: chat.revision, turn: i, feedback },
                );
                update(
                  row,
                  chat.turns.map((t, j) => (j === i ? { ...t, feedback } : t)),
                );
              })
            }
          />
        ))}
        {pending && (
          <article className="chatTurn">
            <div className="chatQuestion">{pending}</div>
            <div className="chatText" aria-live="polite">
              {partial || "Finding passages…"}
            </div>
          </article>
        )}
      </div>
      <div className="chatBottom">
        {error && <p role="alert">{error}</p>}
        <div className="chatBar">
          <select
            aria-label="Summary source"
            disabled={busy}
            value={scope}
            onChange={(e) => focus(e.target.value)}
          >
            <option value="*">All files</option>
            {files.map((f) => (
              <option value={f.id} key={f.id}>
                {title(f)}
              </option>
            ))}
          </select>
          <button disabled={blocked} onClick={() => send(true)}>
            <BookOpen size={16} />
            {remote ? "Summarize excerpts" : "Key excerpts"}
          </button>
          {chat && (
            <label className="check">
              <input
                type="checkbox"
                checked={context}
                disabled={busy}
                onChange={(e) => remember(e.target.checked)}
              />
              Use context
            </label>
          )}
        </div>
        <form
          className="chatComposer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={editor}
            rows={2}
            aria-label="Chat message"
            maxLength={800}
            placeholder={chat ? "Ask a follow-up…" : "Ask your documents…"}
            disabled={busy}
            value={question}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          {pending ? (
            <button
              type="button"
              aria-label="Stop answer"
              onClick={() => controller.current?.abort()}
            >
              <Square size={17} />
            </button>
          ) : (
            <button
              className="primary"
              aria-label="Send message"
              disabled={blocked || !question.trim()}
            >
              <ArrowUp size={19} />
            </button>
          )}
        </form>
        <small>
          Saved to your private history. Check important details against the
          sources.
        </small>
      </div>
      {source && <Passage source={source} close={() => open(undefined)} />}
    </div>
  );
}
