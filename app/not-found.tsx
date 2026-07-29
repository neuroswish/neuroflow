import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Not found · neuroflow",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="lf-not-found">
      <p>neuroflow</p>
      <h1>Track not found</h1>
      <Link href="/">Back to the library</Link>
    </main>
  );
}
