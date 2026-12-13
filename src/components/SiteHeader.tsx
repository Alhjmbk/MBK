"use client";

import Link from "next/link";
import { useColorVersion, type ColorVersion } from "@/lib/theme-store";

export function JbnLogo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dims =
    size === "lg"
      ? "h-12 w-12"
      : size === "sm"
        ? "h-9 w-9"
        : "h-10 w-10";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims}`}
      aria-label="JBN Padel Logo"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 60 60"
        className="h-full w-full drop-shadow-xs"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="60" height="60" rx="4.875" fill="#0A2A6B" />
        <rect x="2.5" y="2.65" width="54.7" height="54.7" rx="2.225" fill="#ffffff" />
        <path
          d="M51.539,6.265H8.163A2.236,2.236,0,0,0,5.928,8.5V51.876a2.238,2.238,0,0,0,2.235,2.236H51.539a2.235,2.235,0,0,0,2.234-2.236V8.5A2.234,2.234,0,0,0,51.539,6.265ZM42.16,41.007A8.512,8.512,0,0,1,39.4,44.282a9.08,9.08,0,0,1-4.3,1.509q-1.606.17-7.744.216H16.535V14.212h12.71a36.672,36.672,0,0,1,5.627.315A8.03,8.03,0,0,1,40.631,18.5a7.206,7.206,0,0,1,.974,3.718,7.521,7.521,0,0,1-4.467,6.9A8.378,8.378,0,0,1,41.605,32a7.649,7.649,0,0,1,1.563,4.792A9.475,9.475,0,0,1,42.16,41.007Z"
          fill="#0A2A6B"
        />
        <path
          d="M31.823,26.748a4.268,4.268,0,0,0,2.594-1.137,3.372,3.372,0,0,0,.942-2.485,3.482,3.482,0,0,0-.814-2.4,3.669,3.669,0,0,0-2.416-1.116q-.955-.109-5.489-.11H22.953v7.355h4.208C29.664,26.857,31.218,26.818,31.823,26.748Z"
          fill="#0A2A6B"
        />
        <path
          d="M33.83,32.6a21.873,21.873,0,0,0-5.693-.456H22.953v8.5H28.9a29.177,29.177,0,0,0,4.4-.2,3.948,3.948,0,0,0,2.329-1.271,3.9,3.9,0,0,0,.9-2.7,4.142,4.142,0,0,0-.693-2.425A3.93,3.93,0,0,0,33.83,32.6Z"
          fill="#0A2A6B"
        />
      </svg>
    </span>
  );
}

export default function SiteHeader({
  active,
  right,
  onNavigate,
  forcedTheme,
}: {
  active: "home" | "register" | "login" | "book" | "my-bookings" | "admin";
  right?: React.ReactNode;
  onNavigate?: (view: "home" | "register" | "login" | "book" | "my-bookings" | "slots") => void;
  forcedTheme?: ColorVersion;
}) {
  const [colorVersion, setVersion] = useColorVersion(forcedTheme);
  const isBlue = colorVersion === "blue";

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur ${
        isBlue ? "border-[#0A2A6B]/15" : "border-pitch-100"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-3">
        {onNavigate ? (
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <JbnLogo />
            <span className="leading-tight">
              <span
                className={`block whitespace-nowrap text-xs font-extrabold uppercase tracking-wider sm:text-sm md:text-base ${
                  isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
                }`}
              >
                JBN PADEL
              </span>
              <span
                className={`block text-[10px] font-bold uppercase tracking-wider sm:text-[11px] ${
                  isBlue ? "text-[#2AA5D8]" : "text-pitch-600"
                }`}
              >
                JBN • RESIDENTS CLUB
              </span>
            </span>
          </button>
        ) : (
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <JbnLogo />
            <span className="leading-tight">
              <span
                className={`block whitespace-nowrap text-xs font-extrabold uppercase tracking-wider sm:text-sm md:text-base ${
                  isBlue ? "text-[#0A2A6B]" : "text-pitch-900"
                }`}
              >
                JBN PADEL
              </span>
              <span
                className={`block text-[10px] font-bold uppercase tracking-wider sm:text-[11px] ${
                  isBlue ? "text-[#2AA5D8]" : "text-pitch-600"
                }`}
              >
                JBN • RESIDENTS CLUB
              </span>
            </span>
          </Link>
        )}

        <nav className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Theme Switcher so bosses can compare Blue & White vs First (Green) version */}
          <div
            className="hidden items-center rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-extrabold sm:inline-flex"
            role="group"
            aria-label="Color Theme Comparison"
          >
            <button
              type="button"
              onClick={() => setVersion("blue")}
              className={`rounded-lg px-2.5 py-1 transition ${
                isBlue
                  ? "bg-[#0A2A6B] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#0A2A6B]"
              }`}
              title="Julius Berger White & Blue Version"
            >
              Blue &amp; White
            </button>
            <button
              type="button"
              onClick={() => setVersion("green")}
              className={`rounded-lg px-2.5 py-1 transition ${
                !isBlue
                  ? "bg-pitch-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-pitch-700"
              }`}
              title="First Version (Green)"
            >
              Green
            </button>
          </div>

          {onNavigate ? (
            <button
              type="button"
              onClick={() => onNavigate("book")}
              className={`rounded-lg px-3 py-2 text-xs font-extrabold transition sm:px-4 sm:text-sm ${
                isBlue
                  ? "bg-[#0A2A6B] text-white shadow-sm hover:bg-[#1A2E6B]"
                  : "bg-pitch-600 text-white shadow-sm hover:bg-pitch-700"
              }`}
            >
              Book a Court
            </button>
          ) : (
            <Link
              href="/"
              className={`rounded-lg px-3 py-2 text-xs font-extrabold transition sm:px-4 sm:text-sm ${
                isBlue
                  ? "bg-[#0A2A6B] text-white shadow-sm hover:bg-[#1A2E6B]"
                  : "bg-pitch-600 text-white shadow-sm hover:bg-pitch-700"
              }`}
            >
              Book a Court
            </Link>
          )}
          <Link
            href="/admin"
            className={`rounded-lg px-3 py-2 text-xs font-extrabold transition sm:px-3.5 sm:text-sm ${
              isBlue
                ? active === "admin"
                  ? "bg-[#0A2A6B] text-white"
                  : "border-2 border-[#0A2A6B] bg-white text-[#0A2A6B] hover:bg-[#0A2A6B]/5"
                : active === "admin"
                  ? "bg-pitch-900 text-white"
                  : "text-slate-600 hover:bg-pitch-50 hover:text-pitch-800"
            }`}
          >
            Admin
          </Link>
          {right}
        </nav>
      </div>
    </header>
  );
}
