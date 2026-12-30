import { useEffect, useState } from "react";
import { api, supa } from "./client";
import { Select } from "./main";
import { title, useProject } from "./project";
type Deployment = {
  id: string;
  pipeline: string;
  used: number;
  quota: number;
  success: number;
  failed: number;
  active: boolean;
  revoked: boolean;
  p50: number | null;
  p95: number | null;
  context_tokens: number;
  daily: { day: string; requests: number; failed: number }[];
  versions: {
    pipeline: string;
    requests: number;
    failed: number;
    p95: number;
    tokens: number;
  }[];
};
export function Deploy() {
  const { base, pipes, act, busy } = useProject();
  const [list, List] = useState<Deployment[]>([]),
    [key, K] = useState(""),
    [id, I] = useState(""),
    [quota, Q] = useState(100),
    [error, E] = useState("");
  const pipeline = id || pipes[0]?.id;
  async function reload() {
    List(await api(base + "/deployments"));
  }
  useEffect(() => {
    api<Deployment[]>(base + "/deployments")
      .then(List)
      .catch((e) => E(e.message));
  }, [base]);
  async function manage(d: Deployment, action: string) {
    if (!confirm("Confirm " + action + " for this endpoint?")) return;
    await act(async () => {
      const result = await api<{ key?: string }>(
        base + "/deployments/" + d.id + "/" + action + "?pipeline=" + pipeline,
        {},
      );
      K(result.key || "");
      await reload();
    });
  }
  return (
    <>
      <div className="panel">
        <h3>Publish a private endpoint</h3>
        <p>
          Requires a bearer key. Each accepted request counts against the
          lifetime quota. External models may incur charges.
        </p>
        <div className="row controls">
          <select
            aria-label="Pipeline version"
            value={pipeline}
            onChange={(e) => I(e.target.value)}
          >
            {pipes.map((p) => (
              <option value={p.id} key={p.id}>
                {title(p)}
              </option>
            ))}
          </select>
          <label>
            Request limit
            <input
              type="number"
              min="1"
              max="10000"
              value={quota}
              onChange={(e) => Q(+e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={!pipeline || busy}
            onClick={() => {
              if (
                confirm(
                  "Publish the selected version as an authenticated endpoint?",
                )
              )
                act(async () => {
                  const result = await api<{ key: string }>(
                    base + "/deployments",
                    { pipeline, quota, approved: true },
                  );
                  K(result.key);
                  await reload();
                });
            }}
          >
            Publish
          </button>
          <button onClick={() => act(reload)}>Refresh usage</button>
        </div>
        {key && (
          <>
            <p>Copy this private key now. It cannot be retrieved later.</p>
            <pre>{key}</pre>
            <button onClick={() => K("")}>Hide key</button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {list.map((d) => {
        const url = location.origin + "/v1/deployments/" + d.id + "/query";
        return (
          <div className="panel" key={d.id}>
            <h3>
              {pipes
                .filter((p) => p.id === d.pipeline)
                .map(title)
                .join("")}{" "}
              · {d.revoked ? "Revoked" : d.active ? "Active" : "Paused"}
            </h3>
            <p>
              {d.used} / {d.quota} requests · {d.success} succeeded · {d.failed}{" "}
              failed · P50 {d.p50?.toFixed(2) ?? "—"} ms · P95{" "}
              {d.p95?.toFixed(2) ?? "—"} ms · {d.context_tokens} context tokens
            </p>
            <details>
              <summary>Activity by day and version</summary>
              <small>
                Requests over the last seven days · UTC · includes failures
              </small>
              <div className="week">
                {d.daily.map((day) => (
                  <div key={day.day}>
                    <strong>{day.requests}</strong>
                    <i
                      title={day.failed + " failed"}
                      style={{
                        height: Math.max(
                          2,
                          (day.requests * 80) /
                            Math.max(...d.daily.map((d) => d.requests), 1),
                        ),
                      }}
                    />
                    <small>{day.day}</small>
                  </div>
                ))}
              </div>
              {d.versions.length ? (
                <div className="table">
                  <table>
                    <thead>
                      <tr>
                        <th>Version</th>
                        <th>Requests</th>
                        <th>Failed</th>
                        <th>P95 ms</th>
                        <th>Context tokens</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.versions.map((v) => (
                        <tr key={v.pipeline}>
                          <td>
                            {pipes
                              .filter((p) => p.id === v.pipeline)
                              .map(title)
                              .join("") || "Removed version"}
                          </td>
                          <td>{v.requests}</td>
                          <td>{v.failed}</td>
                          <td>{v.p95.toFixed(1)}</td>
                          <td>{v.tokens}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  No requests yet. Use the integration examples to run your
                  first query.
                </p>
              )}
            </details>
            <pre>{url}</pre>
            <details>
              <summary>Integration examples</summary>
              <pre>{`curl -X POST ${url} -H "Authorization: Bearer $QELVO_KEY" -H "Content-Type: application/json" -d '{"query":"How does it work?"}'

import requests, os
requests.post("${url}", headers={"Authorization":"Bearer "+os.environ["QELVO_KEY"]}, json={"query":"How does it work?"}).json()

await fetch("${url}", {method:"POST",headers:{Authorization:"Bearer "+process.env.QELVO_KEY,"Content-Type":"application/json"},body:JSON.stringify({query:"How does it work?"})})`}</pre>
            </details>
            <div className="row controls">
              {[
                d.active ? "pause" : "resume",
                "rotate",
                "revoke",
                "rollback",
                "delete",
              ].map((a) => (
                <button key={a} onClick={() => manage(d, a)}>
                  {a === "rollback" ? "Switch to selected version" : a}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
export function Settings() {
  const { space, items, remove, base, act, busy } = useProject();
  const [name, N] = useState("Gemini"),
    [key, K] = useState(""),
    [consent, C] = useState(false),
    [role, R] = useState("viewer"),
    [email, E] = useState("");
  return (
    <>
      <div className="panel">
        <h3>Bring your own key</h3>
        <p>
          Owners can connect a project credential. Editors can use the selected
          model. Keys are encrypted on the server. Reconnecting replaces the
          saved key.
        </p>
        <div className="fields">
          <Select
            label="Provider"
            value={name}
            options={["Gemini", "Groq", "OpenRouter"]}
            set={(provider) => {
              N(provider);
              K("");
              C(false);
            }}
          />
          <label>
            API key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => K(e.target.value)}
            />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => C(e.target.checked)}
          />
          I consent to sending queries and retrieved text to {name} when this
          provider is selected. Provider charges may apply.
        </label>
        <button
          disabled={!consent || !key || busy}
          onClick={() =>
            act(async () => {
              await api(base + "/connect", { name, key, consent });
              K("");
              C(false);
            }, "Model list verified. Run a Playground query to test generation.")
          }
        >
          Test & connect
        </button>
        {items
          .filter((i) => i.kind === "provider")
          .map((i) => (
            <div key={i.id} className="row record">
              {i.name} · {i.data.models.length} models
              <button onClick={() => remove(i)}>Disconnect</button>
            </div>
          ))}
      </div>
      <div className="panel">
        <h3>Workspace access</h3>
        <div className="fields">
          <label>
            Registered email
            <input
              type="email"
              value={email}
              onChange={(e) => E(e.target.value)}
            />
          </label>
          <Select
            label="Permission"
            value={role}
            set={R}
            options={["viewer", "editor", "remove"]}
          />
        </div>
        <button
          onClick={() =>
            act(
              () =>
                api(
                  "/api/spaces/" +
                    space +
                    "/members?role=" +
                    role +
                    "&email=" +
                    encodeURIComponent(email),
                  {},
                ),
              "Access updated",
            )
          }
        >
          Update member
        </button>
      </div>
      <div className="row controls">
        <button
          onClick={() => {
            if (
              confirm(
                "Permanently delete this project, documents, deployments and experiment history?",
              )
            )
              act(async () => {
                await api(base, undefined, "DELETE");
                location.reload();
              });
          }}
        >
          Delete project
        </button>
        <button
          onClick={() => {
            if (
              prompt(
                "Type DELETE to remove your account and all owned workspaces",
              ) === "DELETE"
            )
              act(async () => {
                await api("/api/account", undefined, "DELETE");
                await supa?.auth.signOut();
                location.hash = "";
              });
          }}
        >
          Delete account
        </button>
      </div>
    </>
  );
}
