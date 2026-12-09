import styles from "./training-ui.module.css";

type Props = {
  name: string;
  thumbnailUrl?: string | null;
  videoUrl?: string | null;
};

/**
 * Miniatura di un esercizio: immagine se c'è, altrimenti il primo fotogramma del video
 * (l'importazione da Atlas porta solo video), altrimenti l'iniziale del nome.
 */
export default function ExerciseThumb({ name, thumbnailUrl, videoUrl }: Props) {
  if (thumbnailUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={styles.thumb} src={thumbnailUrl} alt="" loading="lazy" />;
  }
  if (videoUrl) {
    return <video className={styles.thumb} src={`${videoUrl}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />;
  }
  return <span className={styles.thumbFallback} aria-hidden="true">{name.charAt(0).toUpperCase()}</span>;
}
