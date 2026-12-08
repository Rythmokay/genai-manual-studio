import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Minimalist GenAI authentication and workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-black font-sans text-white antialiased">
        {children}
      </body>
    </html>
  );
}
