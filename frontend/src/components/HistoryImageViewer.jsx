import { useEffect } from "react";
import { Download, Trash2, X, Loader2 } from "lucide-react";

function HistoryImageViewer({
  image,
  onClose,
  onDownload,
  onDelete,
  deletingId,
}) {
  useEffect(() => {
    if (!image) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [image, onClose]);

  if (!image) return null;

  const isDeleting = deletingId === image.id;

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
        aria-label="Image agrandie"
        className="flex w-full max-w-5xl flex-col gap-4"
      >
        {/* Nom et fermeture */}
        <div className="flex items-center justify-between gap-4 text-white">
          <p className="min-w-0 truncate text-sm font-medium">
            {image.original_filename || "Image"}
          </p>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-full bg-white/15 p-2 hover:bg-white/25"
          >
            <X size={22} />
          </button>
        </div>

        {/* Image agrandie */}
        <div className="flex h-[70vh] items-center justify-center">
          <img
            src={image.image_url}
            alt={image.original_filename || "Image"}
            className="max-h-full max-w-full object-contain"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onDownload(image.image_url, image.original_filename)}
            className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25"
          >
            <Download size={17} />
            Télécharger
          </button>

          <button
            type="button"
            onClick={() => onDelete(image.id)}
            disabled={deletingId !== null}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50"
          >
            {isDeleting ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Trash2 size={17} />
            )}
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

export default HistoryImageViewer;
