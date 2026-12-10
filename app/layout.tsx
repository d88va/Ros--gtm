import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Content Distribution Engine",
  description: "Turn one piece of content into channel-ready assets. All publishing is simulated.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
