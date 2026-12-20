import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { SupportEmailProvider } from "@/components/support-contact";
import { env } from "@/lib/env";
import RegisterServiceWorker from "./register-sw";
import "./globals.css";

const InterSans = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Scope Iron Pro",
  description: "Estimating, signed proposals, change orders, progress billing and job costing for Canadian electrical, plumbing, HVAC and general carpenter contractors",
  applicationName: "Scope Iron Pro",
  appleWebApp: {
    capable: true,
    title: "Scope Iron Pro",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#020617",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${InterSans.variable} font-sans h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <RegisterServiceWorker />
        {/* Error screens are client components with no props of their own, so they read the address from here */}
        <SupportEmailProvider email={env.supportEmail()}>{children}</SupportEmailProvider>
      </body>
    </html>
  );
}
