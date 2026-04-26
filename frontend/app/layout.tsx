import type { Metadata } from "next";
import { Outfit, Inter } from "next/font/google";
import "./globals.css";

const fontHeading = Outfit({
  variable: "--font-heading",
  subsets: ["latin"],
});

const fontBody = Inter({
  variable: "--font-body",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Swaraj-ID | Worker AI Platform",
  description: "Give India's 450M Informal Workers A True Identity",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${fontHeading.variable} ${fontBody.variable}`}>
        {children}
      </body>
    </html>
  );
}
