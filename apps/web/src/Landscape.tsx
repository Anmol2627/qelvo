import { memo } from "react";

/** A perspective mesh behind the interactive stack. */
export const Landscape = memo(function Landscape() {
  function sample(u: number, v: number) {
    const x = (u - 0.5) * (1 + 0.46 * v) + 0.5;
    const swell =
      0.7 * Math.exp(-((x - 0.86) ** 2) / 0.03) +
      0.23 * Math.exp(-((x - 0.04) ** 2) / 0.02);
    const wave =
      0.51 + 0.27 * Math.sin(x * 14 + v * 3) + 0.23 * Math.cos(x * 18 - v * 5);
    return [
      Math.round(1600 * x),
      Math.round(
        95 + v * v * 202 - 195 * swell * wave - 24 * Math.sin(10 * x + v * 4),
      ),
    ];
  }
  const row = (n: number, f: (t: number) => number[]) =>
    "M" + Array.from({ length: n + 1 }, (_, i) => f(i / n).join(",")).join("L");
  return (
    <svg
      className="landscape"
      viewBox="0 0 1600 300"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="contours">
          <stop stopColor="#ff783e" stopOpacity=".32" />
          <stop offset=".4" stopColor="#72422b" stopOpacity=".25" />
          <stop offset=".76" stopColor="#ef5820" stopOpacity=".58" />
          <stop offset="1" stopColor="#ffab65" stopOpacity=".46" />
        </linearGradient>
      </defs>
      <g stroke="url(#contours)" strokeWidth=".85" fill="none">
        {Array.from({ length: 42 }, (_, i) => (
          <path key={i} d={row(178, (u) => sample(u, i / 41))} />
        ))}
      </g>
      <g stroke="#ff8649" strokeOpacity=".13" strokeWidth=".65" fill="none">
        {Array.from({ length: 105 }, (_, i) => (
          <path key={i} d={row(41, (v) => sample(i / 104, v))} />
        ))}
      </g>
    </svg>
  );
});
