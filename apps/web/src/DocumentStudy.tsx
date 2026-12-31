import { useState } from "react";
import { FileText, ScanLine } from "lucide-react";
import { useProject, title } from "./project";
import { GuidedBuilder } from "./GuidedBuilder";
import "./study.css";

export function DocumentStudy() {
  const { docs } = useProject();
  const [id, pick] = useState("");
  const ready = docs.filter((d) => d.state === "ready");
  const doc = ready.find((d) => d.id === id) || ready[0];
  if (!doc) return null;
  const profile = doc.data.profile;
  const overview = doc.data.overview;
  return (
    <section className="study panel">
      <GuidedBuilder>
        <div className="row studyHead">
          <div className="row">
            <ScanLine size={18} />
            <h3>Document overview</h3>
          </div>
          <span className="spacer" />
          <select
            value={doc.id}
            aria-label="Document overview source"
            onChange={(e) => pick(e.target.value)}
          >
            {ready.map((d) => (
              <option key={d.id} value={d.id}>
                {title(d)}
              </option>
            ))}
          </select>
        </div>

        <span className="microtitle">
          <FileText size={13} /> Key excerpts
        </span>
        {overview?.excerpts.slice(0, 3).map((excerpt, i) => (
          <div className="excerpt" key={i}>
            <p>
              {excerpt.heading && <strong>{excerpt.heading} · </strong>}
              {excerpt.text}
            </p>
            <small>p. {excerpt.page}</small>
          </div>
        ))}
        <div className="topics">
          {overview?.topics.map((word) => (
            <span key={word}>{word}</span>
          ))}
        </div>
        <small>
          {profile.pages} {profile.pages === 1 ? "page" : "pages"} ·{" "}
          {profile.sections} {profile.sections === 1 ? "section" : "sections"} ·{" "}
          {Number(profile.tokens).toLocaleString()} tokens ·{" "}
          {String(profile.language).toUpperCase()}
        </small>
        {doc.data.quality?.length ? (
          <p className="qualityHint">{doc.data.quality[0]}</p>
        ) : null}
      </GuidedBuilder>
    </section>
  );
}
