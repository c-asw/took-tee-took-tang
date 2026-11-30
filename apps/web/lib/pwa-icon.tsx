// App icon drawn in code for next/og ImageResponse: cobalt ring over a thin terra ring on cream paper.
// Everything sits inside the central 80% circle, so the same art works as a maskable icon.

export function appIcon(size: number) {
  const cobalt = Math.round(size * 0.46);
  const cobaltStroke = Math.round(size * 0.1);
  const terra = Math.round(size * 0.62);
  const terraStroke = Math.max(2, Math.round(size * 0.024));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        position: "relative",
        background: "#f4eddf",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: Math.round(size * 0.27),
          top: Math.round(size * 0.2),
          width: terra,
          height: terra,
          borderRadius: "50%",
          border: `${terraStroke}px solid #d85e3f`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: Math.round(size * 0.17),
          top: Math.round(size * 0.3),
          width: cobalt,
          height: cobalt,
          borderRadius: "50%",
          border: `${cobaltStroke}px solid #1746d1`,
          background: "#f4eddf",
        }}
      />
    </div>
  );
}
