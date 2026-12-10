"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BGButton, BGCard, BGStatusBadge } from "@/components/bodygate-ui";
import styles from "./training-ui.module.css";

type Missing = { id: string; name: string; video_url: string };
type Phase = "loading" | "ready" | "running" | "error";

const SIZE = 240;
const PARALLEL = 4;

async function api(init?: RequestInit) {
  const response = await fetch("/api/training/thumbnails", { cache: "no-store", ...init });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.ok === false) throw new Error(json.error ?? "Errore anteprime");
  return json;
}

/** Estrae dal video un fotogramma a metà movimento e lo ritaglia quadrato, come JPEG. */
function frameFromVideo(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const fail = (message: string) => {
      video.removeAttribute("src");
      video.load();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail("Video troppo lento"), 20000);
    video.addEventListener("error", () => { clearTimeout(timer); fail("Video non leggibile"); }, { once: true });
    video.addEventListener("loadeddata", () => {
      video.currentTime = Math.max(0.1, (video.duration || 1) * 0.3);
    }, { once: true });
    video.addEventListener("seeked", () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SIZE;
        canvas.height = SIZE;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas non disponibile");
        const side = Math.min(video.videoWidth, video.videoHeight);
        context.fillStyle = "#fff";
        context.fillRect(0, 0, SIZE, SIZE);
        context.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
        const data = canvas.toDataURL("image/jpeg", 0.82);
        video.removeAttribute("src");
        video.load();
        resolve(data);
      } catch (error) {
        fail(error instanceof Error ? error.message : "Fotogramma non disponibile");
      }
    }, { once: true });
    video.src = url;
  });
}

/** Crea una vera immagine per ogni esercizio che ha solo il video, così si vede in ogni browser e nel PDF. */
export default function ThumbnailGenerator({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [total, setTotal] = useState(0);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState(0);
  const [message, setMessage] = useState("");
  const cancel = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const json = await api();
      setTotal(json.total ?? 0);
      setMissing(json.missing ?? []);
      setPhase("ready");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Errore");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api()
      .then((json) => {
        if (!alive) return;
        setTotal(json.total ?? 0);
        setMissing(json.missing ?? []);
        setPhase("ready");
      })
      .catch((error) => {
        if (!alive) return;
        setMessage(error instanceof Error ? error.message : "Errore");
        setPhase("error");
      });
    return () => { alive = false; cancel.current = true; };
  }, []);

  const autoStarted = useRef(false);

  const run = async () => {
    cancel.current = false;
    setPhase("running");
    setDone(0);
    setFailed(0);
    setMessage("");
    const queue = [...missing];
    const worker = async () => {
      for (;;) {
        const item = queue.shift();
        if (!item || cancel.current) return;
        try {
          const image = await frameFromVideo(item.video_url);
          await api({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ exercise_id: item.id, image }) });
          setDone((value) => value + 1);
        } catch {
          setFailed((value) => value + 1);
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    await refresh();
    onDone();
  };

  // Le immagini mancanti si creano da sole appena si apre la Libreria: nessuno deve ricordarsi di premere il pulsante.
  // Parte una volta sola; se qualcuno fallisce resta il pulsante per riprovare.
  useEffect(() => {
    if (phase === "ready" && missing.length > 0 && !autoStarted.current) {
      autoStarted.current = true;
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, missing]);

  if (phase === "loading") return null;
  if (phase === "error") return <BGCard><p className={styles.countNote} role="alert">Anteprime non disponibili: {message}</p></BGCard>;
  if (missing.length === 0 && phase !== "running") return null;

  return (
    <BGCard>
      <div className={styles.toolbar}>
        <div className={styles.toolbarSearch}>
          <strong>Anteprime esercizi</strong>{" "}
          <BGStatusBadge tone="warning">{total - missing.length} di {total} pronte</BGStatusBadge>
          {phase === "running" ? <p className={styles.countNote}>Creazione in corso: {done} di {missing.length}{failed ? ` (${failed} non riusciti)` : ""}. Non chiudere la pagina.</p> : null}
          {phase !== "running" && failed > 0 ? <p className={styles.countNote} role="alert">{failed} esercizi non riusciti: premi di nuovo per riprovare.</p> : null}
          {phase === "ready" && !failed ? <p className={styles.countNote}>Mancano le immagini di {missing.length} esercizi: le ricavo dai video, ci vogliono pochi minuti.</p> : null}
        </div>
        <BGButton disabled={phase === "running"} onClick={run}>{phase === "running" ? "Creazione…" : "Crea anteprime"}</BGButton>
      </div>
    </BGCard>
  );
}
