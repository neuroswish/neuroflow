import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        alignItems: "center",
        background: "#111111",
        borderRadius: 42,
        color: "#ffffff",
        display: "flex",
        fontFamily: "Arial, sans-serif",
        fontSize: 104,
        fontWeight: 700,
        height: "100%",
        justifyContent: "center",
        letterSpacing: "-0.08em",
        width: "100%",
      }}
    >
      n
    </div>,
    size,
  );
}
