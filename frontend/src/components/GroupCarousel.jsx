import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  Trash2,
  Loader2,
} from "lucide-react";

const GAP = 8;

function getDocumentIcon(filename = "") {
  const extension = filename.split(".").pop().toLowerCase();

  if (extension === "zip") return FileArchive;
  if (["xls", "xlsx", "csv"].includes(extension)) {
    return FileSpreadsheet;
  }
  if (["ppt", "pptx"].includes(extension)) {
    return Presentation;
  }

  return FileText;
}

function GroupCarousel({
  items,
  onOpenImage,
  onDownload,
  onDeleteItem,
  deletingId,
  isDeleting,
}) {
  const containerRef = useRef(null);

  const [dimensions, setDimensions] = useState({
    width: 0,
    desktop: false,
  });

  const [navigationEnabled, setNavigationEnabled] = useState(false);
  const [offset, setOffset] = useState(0);

  // Mesurer l'espace disponible dans la carte.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateDimensions = () => {
      setDimensions({
        width: container.clientWidth,
        desktop: window.matchMedia("(min-width: 640px)").matches,
      });
    };

    updateDimensions();

    const observer = new ResizeObserver(updateDimensions);
    observer.observe(container);

    window.addEventListener("resize", updateDimensions);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateDimensions);
    };
  }, []);

  // Dimensions proches des miniatures individuelles.
  // Sur un écran très étroit, on peut réduire leur largeur.
  const preferredWidth = dimensions.desktop ? 176 : 132;

  const tileWidth =
    dimensions.width > 0
      ? Math.min(
          preferredWidth,
          Math.max(72, Math.floor((dimensions.width - GAP) / 2)),
        )
      : preferredWidth;

  const tileHeight = Math.round((tileWidth * 128) / 176);

  // Nombre de cases pouvant tenir sur une seule rangée.
  const visibleSlots =
    dimensions.width > 0
      ? Math.max(2, Math.floor((dimensions.width + GAP) / (tileWidth + GAP)))
      : 2;

  const hasOverflow = items.length > visibleSlots;

  // La navigation n'est active que si des fichiers débordent.
  const isNavigating = navigationEnabled && hasOverflow;

  // Réserver une case pour +X si nécessaire.
  const initialFileCount = hasOverflow ? visibleSlots - 1 : items.length;

  // Position utilisée uniquement pendant la navigation.
  const currentOffset = isNavigating
    ? Math.min(offset, Math.max(0, items.length - 1))
    : 0;

  // Afficher tous les fichiers lorsqu'ils tiennent sur une rangée.
  const visibleFiles = isNavigating
    ? items.slice(currentOffset, currentOffset + visibleSlots)
    : items.slice(0, initialFileCount);

  const remainingCount = items.length - initialFileCount;

  const startNavigation = () => {
    setOffset(initialFileCount);
    setNavigationEnabled(true);
  };

  const previous = () => {
    setOffset((current) => Math.max(0, current - visibleSlots));
  };

  const next = () => {
    setOffset((current) => Math.min(items.length - 1, current + visibleSlots));
  };

  return (
    <div ref={containerRef} className="w-full min-w-0">
      {/* Rangée horizontale */}
      <div className="flex gap-2 overflow-hidden">
        {visibleFiles.map((item) => {
          const isImage = item.type === "image";
          const url = isImage ? item.image_url : item.file_url;
          const DocumentIcon = getDocumentIcon(item.original_filename);

          return (
            <div
              key={item.id}
              style={{ width: tileWidth }}
              className="relative shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <button
                type="button"
                style={{ height: tileHeight }}
                disabled={!url || isDeleting}
                onClick={() => {
                  if (isImage) {
                    onOpenImage(item);
                  } else {
                    onDownload(url, item.original_filename);
                  }
                }}
                aria-label={
                  isImage
                    ? `Agrandir ${item.original_filename || "l'image"}`
                    : `Télécharger ${item.original_filename || "le document"}`
                }
                className="flex w-full cursor-pointer items-center justify-center overflow-hidden p-2 disabled:opacity-50"
              >
                {isImage && url ? (
                  <img
                    src={url}
                    alt={item.original_filename || "Image"}
                    className="h-full w-full object-contain"
                  />
                ) : isImage ? (
                  <ImageIcon size={30} className="text-slate-400" />
                ) : (
                  <DocumentIcon
                    size={30}
                    className="text-blue-600 dark:text-blue-400"
                  />
                )}
              </button>

              <p
                title={item.original_filename || ""}
                className="truncate px-2 py-1.5 text-xs text-slate-600 dark:text-zinc-300"
              >
                {item.original_filename || "Fichier"}
              </p>

              {/* Suppression individuelle des documents */}
              {!isImage && (
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  disabled={deletingId !== null || isDeleting}
                  aria-label={`Supprimer ${item.original_filename}`}
                  className="absolute right-1 top-1 rounded-md bg-white/90 p-1.5 text-slate-600 shadow-sm hover:text-red-600 disabled:opacity-50 dark:bg-zinc-900/90 dark:text-zinc-300"
                >
                  {deletingId === item.id ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Trash2 size={15} />
                  )}
                </button>
              )}
            </div>
          );
        })}

        {/* La case +X remplace la dernière miniature */}
        {!isNavigating && hasOverflow && (
          <button
            type="button"
            onClick={startNavigation}
            style={{ width: tileWidth }}
            aria-label={`Voir les ${remainingCount} fichiers suivants`}
            className="flex shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xl font-semibold text-slate-700 hover:bg-slate-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            +{remainingCount}
          </button>
        )}
      </div>

      {/* Flèches visibles uniquement après le clic sur +X */}
      {isNavigating && (
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={previous}
            disabled={currentOffset === 0}
            aria-label="Fichiers précédents"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ChevronLeft size={18} />
          </button>

          <span className="text-xs text-slate-500 dark:text-zinc-400">
            {currentOffset + 1}–
            {Math.min(currentOffset + visibleSlots, items.length)}
            {" / "}
            {items.length}
          </span>

          <button
            type="button"
            onClick={next}
            disabled={currentOffset + visibleSlots >= items.length}
            aria-label="Fichiers suivants"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

export default GroupCarousel;
