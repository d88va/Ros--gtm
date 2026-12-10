import "./globals.css";
import type { ReactNode } from "react";
import { Fraunces } from "next/font/google";

// The serif is used for headings only. Everything else uses the system sans-serif.
const serif = Fraunces({ subsets: ["latin"], variable: "--serif", weight: ["500"] });

export const metadata = {
  title: "Content Distribution Engine",
  description: "Turn one piece of content into channel-ready assets. All publishing is simulated.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={serif.variable}>
      <body>{children}</body>
    </html>
  );
}
