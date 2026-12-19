"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";
import { CheckCircle2, Info } from "lucide-react";
import { ApiError } from "@/src/api/client";
import type { Journey } from "@/src/features/journey";

type SrpDockState = {
  docked: boolean;
  journey: Journey | null;
  today: string;
  onOpenMobileModify?: () => void;
  setSrpDock: (next: Partial<Omit<SrpDockState, "setSrpDock">>) => void;
};

export const useSrpDock = create<SrpDockState>()((set) => ({
  docked: false,
  journey: null,
  today: "",
  onOpenMobileModify: undefined,
  setSrpDock: (next) => set(next),
}));

type Preferences = {
  language: "en" | "hi";
  dark: boolean;
  womenOnly: boolean;
  setLanguage: (value: "en" | "hi") => void;
  setDark: (value: boolean) => void;
  setWomenOnly: (value: boolean) => void;
};

type ToastState = {
  message: string | null;
  tone: "success" | "info";
  show: (message: string, tone?: "success" | "info") => void;
  clear: () => void;
};

export const usePreferences = create<Preferences>()((set) => ({
  language: "en",
  dark: false,
  womenOnly: false,
  setLanguage: (language) => set({ language }),
  setDark: (dark) => set({ dark }),
  setWomenOnly: (womenOnly) => set({ womenOnly }),
}));

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export const useToast = create<ToastState>()((set) => ({
  message: null,
  tone: "success",
  show: (message, tone = "success") => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ message, tone });
    toastTimer = setTimeout(() => set({ message: null }), 3200);
  },
  clear: () => set({ message: null }),
}));

export function useText() {
  const language = usePreferences((state) => state.language);
  return (english: string, hindi: string) =>
    language === "hi" ? hindi : english;
}

function ToastBanner() {
  const { message, tone } = useToast();
  if (!message) return null;
  return (
    <div className={`rb-toast ${tone}`} role="status" aria-live="polite">
      {tone === "success" ? (
        <CheckCircle2 size={17} aria-hidden />
      ) : (
        <Info size={17} aria-hidden />
      )}
      <span>{message}</span>
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) =>
              count < 1 && error instanceof ApiError && error.retryable,
          },
          mutations: { retry: false },
        },
      }),
  );

  useEffect(() => {
    const state = usePreferences.getState();
    try {
      state.setLanguage(
        localStorage.getItem("aibus-language") === "hi" ? "hi" : "en",
      );
      const theme = localStorage.getItem("aibus-theme");
      state.setDark(
        theme
          ? theme === "dark"
          : matchMedia("(prefers-color-scheme: dark)").matches,
      );
      state.setWomenOnly(localStorage.getItem("aibus-women") === "1");
    } catch {}
    const apply = ({ language, dark, womenOnly }: Preferences) => {
      document.documentElement.lang = language;
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      try {
        localStorage.setItem("aibus-language", language);
        localStorage.setItem("aibus-theme", dark ? "dark" : "light");
        localStorage.setItem("aibus-women", womenOnly ? "1" : "0");
      } catch {}
    };
    apply(usePreferences.getState());
    return usePreferences.subscribe(apply);
  }, []);

  return (
    <QueryClientProvider client={client}>
      {children}
      <ToastBanner />
    </QueryClientProvider>
  );
}
