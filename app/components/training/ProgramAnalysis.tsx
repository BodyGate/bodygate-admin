"use client";

import { useMemo } from "react";
import { BGSection, BGStatusBadge } from "@/components/bodygate-ui";
import { analyzeProgram, type GroupStatus } from "../../lib/training/programAnalysis";
import type { BuilderProgram, CatalogExercise } from "../../lib/training/programModel";
import styles from "./training-ui.module.css";

const STATUS: Record<GroupStatus, { tone: "success" | "warning" | "neutral" | "danger"; label: string }> = {
  ok: { tone: "success", label: "In fascia" },
  sotto: { tone: "warning", label: "Sotto fascia" },
  sopra: { tone: "danger", label: "Sopra fascia" },
  assente: { tone: "neutral", label: "Non allenato" },
};

export default function ProgramAnalysis({ program, catalog }: { program: BuilderProgram; catalog: CatalogExercise[] }) {
  const analysis = useMemo(() => analyzeProgram(program, catalog), [program, catalog]);
  if (program.days.every((day) => day.exercises.length === 0)) return null;

  return (
    <BGSection title="Analisi della scheda" description="Serie settimanali per gruppo (dirette 1, indirette 0,5) rispetto alla fascia del livello, e durata stimata di ogni seduta.">
      <div className={styles.analysisGrid}>
        <div className={styles.analysisList} role="list" aria-label="Volume settimanale per gruppo muscolare">
          {analysis.groups.map((group) => (
            <div key={group.group} className={styles.analysisRow} role="listitem">
              <span className={styles.analysisName}>{group.label}</span>
              <span className={styles.analysisBar} aria-hidden="true">
                <span className={`${styles.analysisFill} ${group.status === "sopra" ? styles.analysisOver : group.status === "sotto" ? styles.analysisUnder : ""}`.trim()} style={{ width: `${group.high > 0 ? Math.min(100, (group.sets / group.high) * 100) : 0}%` }} />
              </span>
              <span className={styles.analysisValue}>{group.sets}{group.high > 0 ? ` / ${group.low}-${group.high}` : ""}</span>
              <BGStatusBadge tone={STATUS[group.status].tone}>{STATUS[group.status].label}</BGStatusBadge>
            </div>
          ))}
        </div>
        <div className={styles.analysisList} role="list" aria-label="Durata delle sedute">
          {analysis.days.map((day) => (
            <div key={day.key} className={styles.analysisRow} role="listitem">
              <span className={styles.analysisName}>{day.title}</span>
              <span className={styles.analysisValue}>{day.exercises} esercizi · {day.sets} serie · ~{day.minutes} min</span>
              <BGStatusBadge tone={day.minutes > 75 ? "danger" : "success"}>{day.minutes > 75 ? "Troppo lunga" : "Durata ok"}</BGStatusBadge>
            </div>
          ))}
        </div>
      </div>
      {analysis.warnings.length > 0 ? <ul className={styles.issues}>{analysis.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
    </BGSection>
  );
}
