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

  // Mesurer la largeur disponible.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver((entries) => {
      const width = Math.floor(entries[0].contentRect.width);

      const desktop = window.matchMedia("(min-width: 640px)").matches;

      setDimensions((previous) => {
        if (previous.width === width && previous.desktop === desktop) {
          return previous;
        }

        return { width, desktop };
      });
    });

    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // Dimensions des miniatures.
  const preferredWidth = dimensions.desktop ? 176 : 132;

  const tileWidth =
    dimensions.width > 0
      ? Math.min(
          preferredWidth,
          Math.max(72, Math.floor((dimensions.width - GAP) / 2)),
        )
      : preferredWidth;

  const tileHeight = Math.round((tileWidth * 128) / 176);

  // Nombre de miniatures pouvant tenir sur une rangée.
  const visibleSlots =
    dimensions.width > 0
      ? Math.max(1, Math.floor((dimensions.width + GAP) / (tileWidth + GAP)))
      : 2;

  const hasOverflow = items.length > visibleSlots;

  // Nombre de véritables miniatures visibles avant
  // le clic sur +X.
  const initialFileCount = hasOverflow ? visibleSlots - 1 : items.length;

  // Dernière position possible : on doit toujours
  // remplir la rangée au maximum.
  const maxOffset = Math.max(0, items.length - visibleSlots);

  const isNavigating = navigationEnabled && hasOverflow;

  // Position réelle du carrousel.
  const currentOffset = isNavigating ? Math.min(offset, maxOffset) : 0;

  // Distance horizontale parcourue en pixels.
  const translateX = currentOffset * (tileWidth + GAP);

  const remainingCount = items.length - initialFileCount;

  // Premier clic sur +X.
  const startNavigation = () => {
    // Avancer sans dépasser la dernière rangée complète.
    const nextOffset = Math.min(initialFileCount, maxOffset);

    setOffset(nextOffset);
    setNavigationEnabled(true);
  };

  // Reculer de plusieurs miniatures.
  const previous = () => {
    setOffset((current) =>
      Math.max(0, Math.min(current, maxOffset) - visibleSlots),
    );
  };

  // Avancer de plusieurs miniatures.
  const next = () => {
    setOffset((current) =>
      Math.min(maxOffset, Math.min(current, maxOffset) + visibleSlots),
    );
  };

  return (
    <div ref={containerRef} className="w-full min-w-0">
      {/* Fenêtre visible du carrousel */}
      <div
        className="max-w-full overflow-hidden"
        style={{
          width: visibleSlots * tileWidth + (visibleSlots - 1) * GAP,
        }}
      >
        {/* Toutes les miniatures restent dans
            la même rangée et glissent ensemble. */}
        <div
          className="flex w-max gap-2 transition-transform duration-300 ease-in-out motion-reduce:transition-none"
          style={{
            transform: `translate3d(-${translateX}px, 0, 0)`,
          }}
        >
          {items.map((item, index) => {
            const isImage = item.type === "image";
            const url = isImage ? item.image_url : item.file_url;

            const DocumentIcon = getDocumentIcon(item.original_filename);

            return (
              <div
                key={item.id}
                style={{ width: tileWidth }}
                className="relative shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
              >
                {/* Miniature */}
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
                      draggable={false}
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

                {/* Nom du fichier */}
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

                {/* +X : occupe entièrement la dernière
                    case initiale, sans laisser voir
                    l'image située en dessous. */}
                {hasOverflow && index === initialFileCount && (
                  <button
                    type="button"
                    onClick={startNavigation}
                    disabled={isNavigating}
                    aria-label={`Voir les ${remainingCount} fichiers suivants`}
                    style={{
                      opacity: isNavigating ? 0 : 1,
                      pointerEvents: isNavigating ? "none" : "auto",
                    }}
                    className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100 text-xl font-semibold text-slate-700 transition-opacity duration-200 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    +{remainingCount}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Navigation après le clic sur +X */}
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
            disabled={currentOffset >= maxOffset}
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
