"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useText } from "@/src/components/providers";
import { SignIn, useProfile } from "@/src/features/auth";
import { AccountDrawer } from "./nav/AccountDrawer";
import { MobileBottomNav } from "./nav/MobileBottomNav";
import { Navbar } from "./nav/Navbar";
import { RouteProgressBar } from "./motion";

export { SiteFooter } from "./nav/SiteFooter";

export function Shell() {
  const t = useText();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const profile = useProfile();

  const user = profile.data;
  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.phone ||
      "Traveller"
    : null;

  return (
    <>
      <RouteProgressBar />
      <Navbar
        displayName={displayName}
        onOpenAccount={() => setDrawerOpen(true)}
      />

      <MobileBottomNav />

      <AccountDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        user={user}
        displayName={displayName}
        onRequestLogin={() => setLoginOpen(true)}
      />

      <Dialog.Root open={loginOpen} onOpenChange={setLoginOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="backdrop" />
          <Dialog.Content className="rb-login-modal">
            <div className="rb-login-modal-head">
              <Dialog.Title className="rb-login-modal-title">
                {t(
                  "Login to get exciting offers",
                  "शानदार ऑफ़र के लिए लॉग इन करें",
                )}
              </Dialog.Title>
              <Dialog.Close
                className="icon-button"
                aria-label={t("Close", "बंद करें")}
              >
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
            <SignIn compact onSuccess={() => setLoginOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
