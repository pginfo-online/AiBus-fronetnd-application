"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LogOut, Moon, Sun, X } from "lucide-react";
import type { z } from "zod";
import type { profile } from "@/src/api/contracts";
import { ACCOUNT_GROUPS } from "@/src/config/navigation";
import { usePreferences, useText } from "@/src/components/providers";
import { signOutUser } from "@/src/features/auth";
import { fare } from "@/src/features/journey";

export function AccountDrawer({
  open,
  onOpenChange,
  user,
  displayName,
  onRequestLogin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: z.infer<typeof profile> | undefined;
  displayName: string | null;
  onRequestLogin: () => void;
}) {
  const t = useText();
  const client = useQueryClient();
  const { language, dark, womenOnly, setLanguage, setDark, setWomenOnly } =
    usePreferences();

  async function handleSignOut() {
    await signOutUser(client);
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="rb-drawer-backdrop" />
        <Dialog.Content className="rb-drawer" aria-label={t("Account", "खाता")}>
          <div className="rb-drawer-head">
            <Dialog.Title>{t("Account", "खाता")}</Dialog.Title>
            <Dialog.Close
              className="icon-button"
              aria-label={t("Close", "बंद करें")}
            >
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>

          <div className="rb-drawer-body">
            {!user ? (
              <div className="rb-drawer-guest">
                <p>
                  {t(
                    "Log in to manage your bookings, wallet cash, and saved travellers.",
                    "अपनी बुकिंग, वॉलेट और यात्रियों को प्रबंधित करने के लिए लॉग इन करें।",
                  )}
                </p>
                <button
                  type="button"
                  className="button primary pill-btn full-width"
                  onClick={() => {
                    onOpenChange(false);
                    onRequestLogin();
                  }}
                >
                  {t("Log in / Sign up", "लॉग इन / साइन अप")}
                </button>
              </div>
            ) : (
              <Link
                href="/account"
                onClick={() => onOpenChange(false)}
                className="rb-drawer-user"
              >
                <div className="rb-drawer-avatar" aria-hidden>
                  {(displayName || "T")[0].toUpperCase()}
                </div>
                <div className="ab-drawer-user-meta">
                  <strong>{displayName}</strong>
                  <small className="muted">
                    {user.phone
                      ? `+91 ${user.phone}`
                      : user.contactEmail || user.email}
                  </small>
                </div>
                <ChevronRight size={16} className="muted" aria-hidden />
              </Link>
            )}

            {ACCOUNT_GROUPS.map((group) => (
              <div key={group.id} className="rb-drawer-group">
                <span className="rb-drawer-group-title">
                  {t(group.titleEn, group.titleHi)}
                </span>
                {group.items.map(({ href, labelEn, labelHi, Icon, badge }) => (
                  <Link
                    key={href + labelEn}
                    href={href}
                    onClick={() => onOpenChange(false)}
                    className="rb-drawer-row"
                  >
                    <Icon size={17} aria-hidden />
                    <span>{t(labelEn, labelHi)}</span>
                    {badge === "wallet" &&
                      user?.walletBalance !== undefined && (
                        <span className="rb-wallet-badge">
                          {fare(user.walletBalance)}
                        </span>
                      )}
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                ))}
              </div>
            ))}

            <div className="rb-drawer-group">
              <span className="rb-drawer-group-title">
                {t("Preferences", "प्राथमिकताएं")}
              </span>
              <div
                className="rb-lang-pills"
                role="group"
                aria-label={t("Language", "भाषा")}
              >
                <button
                  type="button"
                  className={
                    language === "en" ? "rb-lang-pill active" : "rb-lang-pill"
                  }
                  onClick={() => setLanguage("en")}
                  aria-label="EN · Switch to English"
                >
                  English
                </button>
                <button
                  type="button"
                  className={
                    language === "hi" ? "rb-lang-pill active" : "rb-lang-pill"
                  }
                  onClick={() => setLanguage("hi")}
                  aria-label="हि · Switch to Hindi"
                >
                  हिंदी (Hindi)
                </button>
              </div>

              <button
                type="button"
                className="rb-drawer-row"
                onClick={() => setDark(!dark)}
                aria-label={dark ? "Use light theme" : "Use dark theme"}
              >
                {dark ? (
                  <Sun size={17} aria-hidden />
                ) : (
                  <Moon size={17} aria-hidden />
                )}
                <span>
                  {dark
                    ? t("Switch to light theme", "लाइट थीम")
                    : t("Switch to dark theme", "डार्क थीम")}
                </span>
              </button>

              <label className="rb-drawer-toggle">
                <span>{t("Booking for women", "महिलाओं के लिए बुकिंग")}</span>
                <input
                  type="checkbox"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                />
              </label>

              {user && (
                <button
                  type="button"
                  className="rb-drawer-row danger-row"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut size={17} aria-hidden />
                  <span>{t("Sign out", "लॉग आउट")}</span>
                </button>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
