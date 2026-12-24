import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Devanagari } from "next/font/google";
import { I18nProvider } from "@/components/i18n/i18n-provider";
import { GlobalAlertAlarm } from "@/components/alerts/global-alert-alarm";
import { NativeAuthReturn } from "@/components/native/native-auth-return";
import { ServiceWorkerRegistration } from "@/components/shared/service-worker";
import { Toaster } from "@/components/ui/sonner";
import { getLocale } from "@/lib/i18n/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Nepali text (Devanagari script). Geist has no Devanagari glyphs.
const devanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "JalSuraksha Nepal — Know the Risk. Find Safety. Get Help.",
    template: "%s · JalSuraksha Nepal",
  },
  description:
    "Flood emergency response and evacuation platform for Nepal: live risk, safe routes, shelters, SOS and coordinated rescue.",
  applicationName: "JalSuraksha Nepal",
  appleWebApp: { capable: true, title: "JalSuraksha", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#0f2447",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${geistSans.variable} ${geistMono.variable} ${devanagari.variable} h-full antialiased`}>
      <body className="min-h-full">
        <I18nProvider locale={locale}>
        {!isSupabaseConfigured() && (
          <div role="alert" className="bg-high-strong px-4 py-2 text-center text-sm font-medium text-white">
            Setup required: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set. Live data,
            SOS and sign-in are unavailable. See README → Environment variables.
          </div>
        )}
        {children}
        <GlobalAlertAlarm />
        <Toaster position="top-center" />
        <ServiceWorkerRegistration />
        <NativeAuthReturn />
        </I18nProvider>
      </body>
    </html>
  );
}
