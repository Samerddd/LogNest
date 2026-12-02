import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LogNest",
  description: "Centralized application logs and error tracking.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
