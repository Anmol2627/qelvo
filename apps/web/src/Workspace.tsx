import { useState, useEffect } from "react";
import { ProjectView } from "./ProjectView";
import { Brand } from "./main";
import { api, supa } from "./client";
type Me = {
  email: string;
  spaces: {
    id: string;
    name: string;
    role: string;
    projects: { name: string; id: string }[];
  }[];
};
export default function Workspace() {
  const [me, set] = useState<Me>(),
    [err, E] = useState(""),
    [sid, S] = useState(""),
    [pid, P] = useState("");
  const space = me?.spaces.find((s) => s.id === sid) || me?.spaces[0];
  const project =
    space?.projects.find((p) => p.id === pid) || space?.projects[0];
  function refresh() {
    api<Me>("/api/me")
      .then(set)
      .catch((e) => E(e.message));
  }
  useEffect(refresh, []);
  async function add(workspace: boolean) {
    const name = prompt(workspace ? "Workspace name" : "Project name");
    if (!name) return;
    try {
      const id = await api(
        workspace ? "/api/spaces" : "/api/spaces/" + space?.id + "/projects",
        { name },
      );
      if (workspace) S(id);
      else P(id);
      refresh();
    } catch (e) {
      E((e as Error).message);
    }
  }
  return (
    <main className="wrap">
      <header className="row">
        <Brand />
        <span className="spacer" />
        {me?.email}
        <button
          onClick={async () => {
            await supa?.auth.signOut();
            await api("/api/session", undefined, "DELETE");
            location.hash = "";
          }}
        >
          Sign out
        </button>
      </header>
      {err && (
        <p role="alert">
          {err} <a href="#login">Sign in</a>
        </p>
      )}
      {me && (
        <div className="row controls">
          <select
            aria-label="Workspace"
            value={space?.id}
            onChange={(e) => S(e.target.value)}
          >
            {me.spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button onClick={() => add(true)}>New workspace</button>
          {space && (
            <>
              <select
                aria-label="Project"
                value={project?.id}
                onChange={(e) => P(e.target.value)}
              >
                {space.projects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button onClick={() => add(false)}>New project</button>
            </>
          )}
        </div>
      )}
      {project && space ? (
        <ProjectView
          key={project.id}
          name={project.name}
          id={project.id}
          space={space.id}
        />
      ) : me ? (
        <div className="info">
          <h2>
            {space
              ? "Create your first project"
              : "Create your first workspace"}
          </h2>
          <p>
            {space
              ? "Use New project above to group documents, versions and experiments."
              : "Use New workspace above to start a private collection of projects."}
          </p>
        </div>
      ) : null}
    </main>
  );
}
