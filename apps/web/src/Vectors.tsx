import { useState, useEffect } from "react";
import { api, type Hit } from "./client";
import { useProject } from "./project";
import "./vectors.css";

type Pair = {
  first: number[];
  second?: number[];
  compare?: number;
  model: string;
  cosine?: number;
  distance?: number;
};

export function Vectors({
  id,
  selected,
  chunks,
}: {
  id: string;
  selected: number;
  chunks: Hit[];
}) {
  const { base } = useProject();
  const [compare, pick] = useState("");
  const [dimension, inspect] = useState(0);
  const [pair, show] = useState<Pair>();
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    api<Pair>(
      base +
        "/vectors/" +
        id +
        "/" +
        selected +
        (compare ? "?compare=" + compare : ""),
    )
      .then((p) => {
        if (active) show(p);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, base, selected, compare]);
  const limit = pair
    ? Math.max(
        0.00001,
        ...pair.first.map(Math.abs),
        ...(pair.second || []).map(Math.abs),
      )
    : 1;
  const other = pair?.compare;
  return (
    <section className="vectorPanel">
      <div className="row controls">
        <h4>Vector dimensions</h4>
        <span className="spacer" />
        {chunks.length > 1 && (
          <select
            aria-label="Compare embedding"
            value={compare}
            onChange={(e) => {
              show(undefined);
              fail("");
              pick(e.target.value);
            }}
          >
            <option value="">Nearest by cosine</option>
            {chunks.map((c, i) =>
              i === selected ? null : (
                <option key={i} value={i}>
                  #{i + 1} · {c.name} · p. {c.page}
                </option>
              ),
            )}
          </select>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !pair ? (
        <small>Loading vector values…</small>
      ) : (
        <>
          <div className="vectorStats">
            <span>
              {pair.model} · {pair.first.length} dimensions
            </span>
            {other != null && (
              <>
                <span>Cosine {pair.cosine?.toFixed(4)}</span>
                <span>L2 distance {pair.distance?.toFixed(4)}</span>
              </>
            )}
          </div>
          <div className="vectorMaps">
            {[pair.first, pair.second].map(
              (vector, j) =>
                vector && (
                  <div key={j}>
                    <div className="row">
                      <strong>
                        Chunk #{(j === 0 ? selected : other!) + 1}
                      </strong>
                      <span className="spacer" />
                      <code>{vector[dimension].toFixed(6)}</code>
                    </div>
                    <div className="vectorCells" aria-hidden="true">
                      {vector.map((v, i) => (
                        <i
                          key={i}
                          className={dimension === i ? "picked" : ""}
                          style={{
                            backgroundColor: `color-mix(in srgb, ${v < 0 ? "#438df5" : "#fd6c2e"} ${100 * Math.sqrt(Math.abs(v) / limit)}%, var(--raised))`,
                          }}
                          onPointerEnter={() => inspect(i)}
                          onClick={() => inspect(i)}
                        />
                      ))}
                    </div>
                  </div>
                ),
            )}
          </div>
          <div className="legend">
            <span>−{limit.toFixed(3)}</span>
            <i />
            <span>0</span>
            <i />
            <span>+{limit.toFixed(3)}</span>
          </div>
          <label>
            Dimension {dimension + 1} of {pair.first.length}
            <input
              aria-label="Vector dimension"
              type="range"
              min={1}
              max={pair.first.length}
              value={dimension + 1}
              onChange={(e) => inspect(Number(e.target.value) - 1)}
            />
          </label>
          <small>
            Hover or tap a cell, or use the slider. Blue means negative and
            orange means positive. Color intensity uses a shared square-root
            scale. Individual dimensions have no assigned topic.
          </small>
          {other != null && (
            <details open>
              <summary>Compare text · chunk #{other + 1}</summary>
              <pre>{chunks[other].text}</pre>
            </details>
          )}
        </>
      )}
    </section>
  );
}
