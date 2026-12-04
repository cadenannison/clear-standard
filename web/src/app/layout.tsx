import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Daentra Digital Twin · Ask the twin",
  description: "Run experiments on a digital twin of the clinic before the real one.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
