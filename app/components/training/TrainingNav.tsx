"use client";

import { usePathname } from "next/navigation";
import { BGPillNav } from "@/components/bodygate-ui";
import styles from "./training-ui.module.css";

const ITEMS = [
  { href: "/training", label: "Dashboard", exact: true },
  { href: "/training/clients", label: "Atleti" },
  { href: "/training/programs", label: "Schede" },
  { href: "/training/sessions", label: "Sessioni" },
  { href: "/training/library", label: "Libreria" },
];

export default function TrainingNav() {
  const pathname = usePathname() ?? "";
  return (
    <div className={styles.nav}>
      <BGPillNav
        items={ITEMS.map((item) => ({
          href: item.href,
          label: item.label,
          active: item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`),
        }))}
      />
    </div>
  );
}
