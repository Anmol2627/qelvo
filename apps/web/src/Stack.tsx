import { useState, useRef, type PointerEvent, type CSSProperties } from "react";
function slab(
  y: number,
  fill: string,
  side: string,
  edge: string,
  texture: string,
) {
  return (
    <g transform={"translate(0 " + y + ")"}>
      <path
        d="M120 10V26Q120 32 130 37L282 115Q300 124 318 115L470 37Q480 32 480 26V10"
        fill={side}
        stroke={edge}
      />
      <path
        d="M130 -1L282 -79Q300 -88 318 -79L470 -1Q490 10 470 21L318 99Q300 108 282 99L130 21Q110 10 130 -1Z"
        stroke={edge}
        fill={fill}
      />
      <path
        d="M130 -1L282 -79Q300 -88 318 -79L470 -1Q490 10 470 21L318 99Q300 108 282 99L130 21Q110 10 130 -1Z"
        fill={texture}
      />
    </g>
  );
}
export function Stack() {
  const [expanded, setExpanded] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  function track(event?: PointerEvent<SVGSVGElement>) {
    const root = svg.current;
    if (!root) return;
    const matrix = root.getScreenCTM();
    const pointer =
      event && matrix && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? new DOMPoint(event.clientX, event.clientY).matrixTransform(
            matrix.inverse(),
          )
        : null;
    root.style.setProperty(
      "--tilt-x",
      pointer ? (pointer.x - 305) * 0.038 + "px" : "0px",
    );
    root.style.setProperty(
      "--tilt-y",
      pointer ? (pointer.y - 232) * 0.028 + "px" : "0px",
    );
    for (const tile of root.querySelectorAll<SVGGElement>(".tile")) {
      const distance = pointer
        ? Math.hypot(
            pointer.x - Number(tile.dataset.x),
            (pointer.y - Number(tile.dataset.y)) * 1.55,
          )
        : Infinity;
      const rise = Math.max(0, 1 - distance / 86);
      tile.style.setProperty("--rise", -rise * 23 + "px");
      tile.classList.toggle("nearby", distance < 36);
    }
  }
  function depth(layer: number): CSSProperties {
    return {
      "--sx": "calc(var(--tilt-x, 0px) * " + layer + ")",
      "--sy":
        "calc(var(--tilt-y, 0px) * " +
        layer +
        " - " +
        (expanded ? 26 * layer : 0) +
        "px)",
    } as CSSProperties;
  }
  const toggle = () => setExpanded((v) => !v);

  return (
    <svg
      className="stack"
      viewBox="0 0 610 465"
      role="button"
      ref={svg}
      tabIndex={0}
      aria-pressed={expanded}
      aria-label={
        expanded ? "Collapse retrieval layers" : "Expand retrieval layers"
      }
      onPointerMove={(e) => {
        if (e.pointerType !== "touch") track(e);
      }}
      onPointerLeave={() => track()}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      }}
    >
      <title>
        Explore the retrieval stack. Click or tap to separate the layers.
      </title>
      <defs>
        {[
          ["silver", "#313138", "#777789", "#1b1d24", "#41434c"],
          ["orange", "#fa4106", "#ff9a58", "#ff4504", "#c62d00"],
          ["dark", "#140f14", "#514147", "#17151b", "#292328"],
          ["hot", "#ffb887", "#ff691d", "#ff4c00", "#ff7836"],
        ].map(([id, ...cols]) => (
          <linearGradient
            key={id}
            id={id}
            x2={id === "hot" ? "0" : "1"}
            y2={id === "hot" ? "1" : "0"}
          >
            {cols.map((c, i) => (
              <stop key={i} offset={[0, 0.46, 0.56, 1][i]} stopColor={c} />
            ))}
          </linearGradient>
        ))}
        <pattern
          id="micro"
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="scale(1 .52) rotate(45)"
        >
          <circle cx="2" cy="2" r="1.24" fill="#ffa17c" />
        </pattern>
        <pattern
          id="grid"
          width="28"
          height="28"
          patternUnits="userSpaceOnUse"
          patternTransform="scale(1 .52) rotate(45)"
        >
          <path d="M0 28V0H28" stroke="#646471" fill="none" />
        </pattern>
        <filter id="shadow" x="-50%" width="200%" y="-100%" height="300%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>
      <g
        stroke="#ada9a2"
        opacity=".48"
        strokeWidth=".8"
        strokeDasharray="4 5"
        fill="none"
      >
        <path d="M300 444V15M121 350V86M479 350V86M41 281L300 417L558 281M45 183L300 50L554 183" />
      </g>
      <ellipse
        cx="300"
        cy="358"
        rx="156"
        ry="58"
        fill="#fe5020"
        opacity=".2"
        filter="url(#shadow)"
      />
      <g className="plate" style={depth(-1)}>
        {slab(294, "#24252e", "url(#silver)", "#7b7b8a", "url(#grid)")}
      </g>
      <ellipse
        cx="300"
        cy="293"
        rx="125"
        ry="45"
        opacity=".28"
        filter="url(#shadow)"
      />
      {slab(207, "#201b20", "url(#dark)", "#855040", "url(#micro)")}
      <g
        className="signal-line"
        fill="none"
        stroke="#ff5718"
        strokeWidth="1.3"
        strokeDasharray="3 4"
      >
        {[150, 224, 300, 376, 450].map((x) => (
          <path
            key={x}
            d={"M" + x + " " + (190 - Math.abs(x - 300) * 0.51) + "v100"}
          />
        ))}
      </g>
      <g className="tiles plate" style={depth(1)}>
        {Array.from({ length: 7 }, (_, j) =>
          Array.from({ length: 7 }, (_, i) => {
            const lift =
              i === 2 && j === 1
                ? 26
                : i === 4 && j === 4
                  ? 23
                  : i === 0 && j === 4
                    ? 18
                    : i === 5 && j === 2
                      ? 10
                      : 0;
            return (
              <g
                key={i + "-" + j}
                transform={
                  "translate(" +
                  (300 + (i - j) * 25.5) +
                  " " +
                  (46 + (i + j) * 13.25 - lift) +
                  ")"
                }
              >
                <g
                  className="tile"
                  data-x={300 + (i - j) * 25.5}
                  data-y={46 + (i + j) * 13.25 - lift}
                >
                  <g
                    className={lift ? "feature" : ""}
                    style={{ animationDelay: -(i + j) * 0.45 + "s" }}
                  >
                    <path
                      d="M-24 0V15L0 27.5L24 15V0"
                      fill="url(#orange)"
                      stroke="#cc3b00"
                      strokeWidth=".6"
                    />
                    <path
                      className="tile-top"
                      d="M0 -12.5L24 0L0 12.5L-24 0Z"
                      fill={lift ? "#ffbb8f" : "url(#hot)"}
                      stroke="#ffc89d"
                      strokeWidth=".8"
                    />
                  </g>
                </g>
              </g>
            );
          }),
        )}
      </g>
      {[
        ["Retrieval", 448, 123, 499, 75],
        ["Embeddings", 153, 231, 72, 192],
        ["Documents", 447, 323, 515, 280],
      ].map(([title, x, y, a, b]) => (
        <g
          className="leader"
          style={depth(
            title === "Retrieval" ? 1 : title === "Documents" ? -1 : 0,
          )}
          key={title}
        >
          <path d={`M${x} ${y}L${a} ${b}v-11`} stroke="#bbb2ad" fill="none" />
          <circle cx={x} cy={y} r="4" fill="#ff5617" stroke="white" />
          <rect
            x={+a - 49}
            y={+b - 36}
            width="98"
            height="26"
            rx="4"
            fill="#15161b"
            stroke="#4b4543"
          />
          <text
            textAnchor="middle"
            x={a}
            y={+b - 19}
            fontFamily="IBM Plex Mono"
            fontSize="12"
            fill="#fff2e7"
          >
            {title}
          </text>
        </g>
      ))}
    </svg>
  );
}
