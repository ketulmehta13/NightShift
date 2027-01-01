const stars = [
  [6, 18], [14, 42], [23, 12], [31, 30], [42, 16], [51, 38], [63, 10], [71, 28], [88, 44], [95, 14],
] as const;
const far = [
  [0, 46], [9, 62], [17, 38], [26, 70], [34, 50], [45, 78], [53, 42], [62, 60], [71, 48], [80, 74], [89, 54],
] as const;

/** The back layer. */
export function Sky() {
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <div className="absolute inset-0 bg-city-sky-morning" />
      {/* Changing the theme fades the night in or out over the morning. */}
      <div className="city-fade absolute inset-0 bg-city-sky-night opacity-0 dark:opacity-100">
        {stars.map(([left, top]) => (
          <span key={left} className="absolute size-0.5 rounded-full bg-[#eef0f7]" style={{ left: `${left}%`, top: `${top}%` }} />
        ))}
        <span className="absolute top-6 right-8 size-8 rounded-full bg-[#dfe4f5]" />
      </div>
    </div>
  );
}

/** The middle layer, behind each building. It stands for no project. */
export function FarSkyline() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute inset-x-0 bottom-0 h-1/2 w-full"
    >
      {far.map(([x, height]) => (
        <rect key={x} x={x} y={100 - height} width="11.2" height={height} className="fill-city-far" />
      ))}
    </svg>
  );
}
