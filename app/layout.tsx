import type { Metadata } from "next";
import { Inter, Newsreader, JetBrains_Mono } from "next/font/google";
// @ts-ignore Next.js handles global CSS imports; CSS declarations may be unavailable in the editor.
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-serif",
});
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "JustDrop — You record. We edit.",
  description: "Turn raw product videos into studio-grade reels.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${newsreader.variable} ${mono.variable}`}
    >
      <body className="bg-[#F4EFEA] text-[#111111] font-sans antialiased flex justify-center min-h-screen">
        <main className="w-full max-w-[430px] min-h-screen bg-[#F4EFEA] relative overflow-x-hidden shadow-2xl">
          {children}
        </main>
      </body>
    </html>
  );
}
