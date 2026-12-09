"use client";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { usePathname } from "next/navigation";
// Fonts ship with the app (latin, variable weight) so the build never has to download them from Google Fonts
const manrope = localFont({
  src: "./fonts/manrope-latin.woff2",
  variable: "--font-manrope",
  weight: "200 800",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

import { StoreProvider } from "@/store/store-provider";
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";

  return (
    <html lang="en" className={`${manrope.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body className="antialiased font-sans">
        <StoreProvider>
          {/* The app has no dark mode, so toasts stay light even when the device is set to dark */}
          <Toaster position="bottom-right" theme="light" closeButton />
          {isLoginPage ? (
            <>{children}</>
          ) : (
            <SidebarProvider>
              <AppSidebar variant="inset" />
              <SidebarInset>
                <SiteHeader />
                <main className="w-full relative flex-1 flex flex-col">
                  {children}
                </main>
              </SidebarInset>
            </SidebarProvider>
          )}
        </StoreProvider>
      </body>
    </html>
  );
}
