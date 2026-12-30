import { useEffect, useState } from "react";
import {
  FolderPlus,
  Layers,
  ArrowRight,
  LoaderCircle,
  Check,
  Plus,
  LogOut,
} from "lucide-react";
import { ProjectView } from "./ProjectView";
import { Brand, ThemeToggle } from "./main";
import { api, supa } from "./client";

type Project = { name: string; id: string };
type Space = Project & { role: string; projects: Project[] };
type Me = { email: string; spaces: Space[] };
type Form = "workspace" | "project";
const last = (key: string) => localStorage.getItem("qelvo." + key) || "";

function Setup({
  kind,
  space,
  close,
  submit,
  busy,
  error,
}: {
  kind: Form;
  space?: Space;
  close?: () => void;
  submit: (name: string) => void;
  busy: boolean;
  error: string;
}) {
  const newSpace = kind === "workspace";
  const [name, N] = useState("");
  const Icon = newSpace ? Layers : FolderPlus;
  return (
    <form
      className="setup panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && !busy) submit(name.trim());
      }}
    >
      <div className="setupicon">
        <Icon size={26} />
      </div>
      {!close && (
        <div className="steps">
          {["Workspace", "Project", "Documents"].map((v, i) => (
            <span key={v} className={i === (newSpace ? 0 : 1) ? "current" : ""}>
              {i === 0 && !newSpace ? <Check size={14} /> : i + 1} {v}
            </span>
          ))}
        </div>
      )}
      <h2>
        {close
          ? "New " + kind
          : newSpace
            ? "Create your workspace"
            : "Create your first project"}
      </h2>
      <p>
        {newSpace ? (
          "A private space for your projects, documents and experiments."
        ) : (
          <>
            Add a project to <strong>{space?.name}</strong> to start building a
            retrieval pipeline.
          </>
        )}
      </p>
      <label>
        {newSpace ? "Workspace name" : "Project name"}
        <input
          autoFocus
          required
          value={name}
          maxLength={80}
          placeholder={
            newSpace ? "e.g. Research team" : "e.g. Product documentation"
          }
          onChange={(e) => N(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        {close && (
          <button type="button" onClick={close}>
            Cancel
          </button>
        )}
        <button className="primary" disabled={busy || !name.trim()}>
          {busy ? (
            <LoaderCircle className="spin" size={16} />
          ) : (
            <>
              Create {kind}
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
export default function Workspace() {
  const [me, M] = useState<Me>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [sid, S] = useState(() => last("space")),
    [pid, P] = useState(() => last("project")),
    [form, F] = useState<Form>();
  const space = me?.spaces.find((s) => s.id === sid) || me?.spaces[0],
    project = space?.projects.find((p) => p.id === pid) || space?.projects[0];
  const selectSpace = (id: string) => {
    S(id);
    localStorage.setItem("qelvo.space", id);
    P("");
  };
  const selectProject = (id: string) => {
    P(id);
    localStorage.setItem("qelvo.project", id);
  };
  const load = () => {
    E("");
    api<Me>("/api/me")
      .then(M)
      .catch((e) => E(e.message));
  };
  useEffect(load, []);
  async function signout() {
    try {
      if (supa) {
        const { error } = await supa.auth.signOut({ scope: "local" });
        if (error) throw error;
      } else await api("/api/session", undefined, "DELETE");
      location.hash = "home";
    } catch (e) {
      E((e as Error).message);
    }
  }
  const kind = form || (!space ? "workspace" : "project");
  async function create(name: string) {
    if (!me) return;
    B(true);
    E("");
    try {
      if (kind === "workspace") {
        const id = await api("/api/spaces", { name });
        M({
          ...me,
          spaces: [...me.spaces, { id, name, role: "owner", projects: [] }],
        });
        selectSpace(id);
      } else if (space) {
        const id = await api("/api/spaces/" + space.id + "/projects", { name });
        M({
          ...me,
          spaces: me.spaces.map((s) =>
            s.id === space.id
              ? { ...s, projects: [...s.projects, { id, name }] }
              : s,
          ),
        });
        selectProject(id);
      }
      F(undefined);
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  const open = (kind: Form) => {
    E("");
    F(kind);
  };
  if (!me)
    return (
      <div className="auth">
        <Brand />
        <div className="panel">
          {error ? (
            <>
              <h3>Couldn’t load your workspace</h3>
              <p role="alert">{error}</p>
              <div className="row">
                <button onClick={load}>Retry</button>
                <a className="btn" href="#login">
                  Sign in
                </a>
              </div>
            </>
          ) : (
            <p className="row" role="status">
              <LoaderCircle size={18} className="spin" />
              Opening your workspace…
            </p>
          )}
        </div>
      </div>
    );
  const setup = (
    <Setup
      key={kind}
      kind={kind}
      space={space}
      busy={busy}
      error={error}
      submit={create}
      close={
        form
          ? () => {
              F(undefined);
              E("");
            }
          : undefined
      }
    />
  );
  if (!space || !project)
    return (
      <main className="onboard">
        <header className="row wrap">
          <Brand />
          <span className="spacer" />
          <ThemeToggle />
          <button onClick={signout}>Sign out</button>
        </header>
        <section>
          {space?.role === "viewer" ? (
            <p>Ask your workspace owner to create a project.</p>
          ) : (
            setup
          )}
          {space && (
            <div className="row backline">
              <select
                aria-label="Workspace"
                value={space.id}
                onChange={(e) => selectSpace(e.target.value)}
              >
                {me.spaces.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button onClick={() => open("workspace")}>New workspace</button>
            </div>
          )}
        </section>
      </main>
    );
  return (
    <>
      <ProjectView
        key={project.id}
        name={project.name}
        id={project.id}
        space={space.id}
        workspace={space.name}
        errorMessage={!form ? error : ""}
        account={
          <div className="accountLine">
            <span className="avatar">{me.email[0].toUpperCase()}</span>
            <div>
              <strong title={me.email}>{me.email}</strong>
              <small>{space.role}</small>
            </div>
            <button onClick={signout} aria-label="Sign out" title="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        }
        switcher={
          <div className="switchers">
            <div className="railLabel">
              <label htmlFor="space-select">Workspace</label>
              <button
                aria-label="New workspace"
                title="New workspace"
                onClick={() => open("workspace")}
              >
                <Plus size={15} />
              </button>
            </div>
            <select
              id="space-select"
              aria-label="Workspace"
              value={space.id}
              onChange={(e) => selectSpace(e.target.value)}
            >
              {me.spaces.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <div className="railLabel">
              <label htmlFor="project-select">Project</label>
              {space.role !== "viewer" && (
                <button
                  aria-label="New project"
                  title="New project"
                  onClick={() => open("project")}
                >
                  <Plus size={15} />
                </button>
              )}
            </div>
            <select
              id="project-select"
              aria-label="Project"
              value={project.id}
              onChange={(e) => selectProject(e.target.value)}
            >
              {space.projects.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        }
      />
      {form && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-label={"New " + kind}
          onKeyDown={(e) => {
            if (e.key === "Escape") F(undefined);
          }}
        >
          {setup}
        </div>
      )}
    </>
  );
}
