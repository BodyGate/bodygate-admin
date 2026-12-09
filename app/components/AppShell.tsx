"use client";

import { usePathname } from "next/navigation";
import { PlatinumAppShell } from "@/components/bodygate-ui";
import { useCurrentPermissions } from "../hooks/useCurrentPermissions";
import { isTrainingOnlyRole } from "../lib/auth/roleScopes";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";

  const isReceiptPage =
    pathname.startsWith("/customers/") && pathname.includes("/receipt/");
  const isContractPrintPage =
    pathname.startsWith("/customers/") && pathname.endsWith("/contract/print");

  const isPublicStandalonePage =
    pathname.startsWith("/mobile") ||
    pathname.startsWith("/staff-mobile") ||
    pathname.startsWith("/pass") ||
    pathname.startsWith("/scheda") ||
    pathname.startsWith("/login") ||
    isReceiptPage ||
    isContractPrintPage;

  const isIsolatedUiLab = pathname.startsWith("/ui-lab/platinum");

  if (isIsolatedUiLab) {
    return children;
  }

  if (isPublicStandalonePage) {
    return (
      <main
        className="app-standalone-shell"
        style={{
          minHeight: "100vh",
          background: isReceiptPage || isContractPrintPage || pathname.startsWith("/scheda") ? "#ffffff" : "#050505",
        }}
      >
        {children}
      </main>
    );
  }

  return <OperationalShell>{children}</OperationalShell>;
}

function OperationalShell({ children }: { children: React.ReactNode }) {
  const { loading: permissionsLoading, hasPermission, roleKey } = useCurrentPermissions();

  return (
    <PlatinumAppShell
      runtime
      trainingOnly={isTrainingOnlyRole(roleKey)}
      systemStatus="Da verificare"
      paymentsAccess={
        permissionsLoading ? "loading" : hasPermission("view_payments") ? "allowed" : "denied"
      }
    >
      {children}
    </PlatinumAppShell>
  );
}
