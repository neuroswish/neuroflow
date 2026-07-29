import { ImageResponse } from "next/og";

export const alt = "Neuroflow Spotify liked songs coverflow";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        alignItems: "center",
        background: "#f6f6f3",
        color: "#111111",
        display: "flex",
        fontFamily: "Arial, sans-serif",
        height: "100%",
        justifyContent: "center",
        overflow: "hidden",
        position: "relative",
        width: "100%",
      }}
    >
      <div style={{ display: "flex", gap: 28, opacity: 0.92, position: "absolute", transform: "rotate(-4deg)", top: 105 }}>
        {["#2f5d50", "#c96f4a", "#24242b", "#e5bd54", "#526d9b"].map((color, index) => (
          <div
            key={color}
            style={{
              background: `linear-gradient(145deg, ${color}, #111111)`,
              borderRadius: 34,
              boxShadow: index === 2 ? "0 30px 70px #00000033" : "none",
              display: "flex",
              height: index === 2 ? 340 : 292,
              transform: `rotate(${(index - 2) * -3}deg)`,
              width: index === 2 ? 340 : 292,
            }}
          />
        ))}
      </div>
      <div style={{ alignItems: "center", bottom: 48, display: "flex", justifyContent: "space-between", left: 58, position: "absolute", right: 58 }}>
        <span style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.05em" }}>neuroflow</span>
        <span style={{ color: "#11111188", fontSize: 24 }}>my Spotify liked songs</span>
      </div>
    </div>,
    size,
  );
}
