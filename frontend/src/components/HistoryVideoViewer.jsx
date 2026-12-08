import { useEffect } from "react";
import { Download, X } from "lucide-react";

function HistoryVideoViewer({ video, onClose, onDownload }) {
  // Fermer avec Échap.
  useEffect(() => {
    if (!video) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [video, onClose]);

  if (!video) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lecteur vidéo"
        className="flex w-full max-w-5xl flex-col gap-4"
      >
        {/* Barre supérieure */}
        <div className="flex items-center justify-between gap-4 text-white">
          <p className="min-w-0 truncate text-sm font-medium">
            {video.original_filename || "Vidéo"}
          </p>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le lecteur"
            className="shrink-0 rounded-full bg-white/15 p-2 hover:bg-white/25"
          >
            <X size={22} />
          </button>
        </div>

        {/* Lecteur HTML5 */}
        {video.video_url ? (
          <video
            key={video.id}
            src={video.video_url}
            poster={video.thumbnail_url || undefined}
            controls
            preload="none"
            playsInline
            className="max-h-[75vh] w-full rounded-lg bg-black"
          />
        ) : (
          <p className="py-12 text-center text-sm text-white">
            Cette vidéo est momentanément indisponible.
          </p>
        )}

        {/* Actions */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onDownload(video.video_url, video.original_filename)}
            disabled={!video.video_url}
            className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-4 py-2 text-sm font-medium text-white hover:bg-white/25 disabled:opacity-50"
          >
            <Download size={17} />
            Télécharger
          </button>
        </div>
      </div>
    </div>
  );
}

export default HistoryVideoViewer;
