import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  Trash2,
  Loader2,
} from "lucide-react";

const FILES_PER_PAGE = 4;

function getDocumentIcon(filename = "") {
  const extension = filename.split(".").pop().toLowerCase();

  if (extension === "zip") return FileArchive;
  if (["xls", "xlsx", "csv"].includes(extension)) {
    return FileSpreadsheet;
  }
  if (["ppt", "pptx"].includes(extension)) return Presentation;

  return FileText;
}

function GroupedHistoryCard({
  group,
  formatAge,
  formatExpiration,
  formatSize,
  onOpenImage,
  onDownload,
  onDownloadAll,
  onDeleteItem,
  onDeleteGroup,
  deletingId,
  deletingGroupId,
}) {
  const [page, setPage] = useState(0);
  const [navigationEnabled, setNavigationEnabled] = useState(false);

  const items = group.items;
  const totalPages = Math.ceil(items.length / FILES_PER_PAGE);
  const currentPage = Math.min(page, totalPages - 1);

  const start = currentPage * FILES_PER_PAGE;
  const visibleFiles = items.slice(start, start + FILES_PER_PAGE);

  const remainingCount = items.length - FILES_PER_PAGE;
  const isDeleting = deletingGroupId === group.groupId;

  const startNavigation = () => {
    setNavigationEnabled(true);
    setPage(1);
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 dark:border-zinc-800 dark:bg-zinc-900">
      {/* Titre du groupe */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
          {group.title}
        </h3>

        <span className="text-sm text-slate-500 dark:text-zinc-400">
          {formatSize(group.totalSize)}
        </span>
      </div>

      {/* Carrousel */}
      <div className="flex items-center gap-2">
        {navigationEnabled && (
          <button
            type="button"
            onClick={() => setPage(Math.max(0, currentPage - 1))}
            disabled={currentPage === 0}
            aria-label="Fichiers précédents"
            className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ChevronLeft size={18} />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <div className="grid max-w-[480px] grid-cols-3 gap-2 sm:grid-cols-5">
            {visibleFiles.map((item) => {
              const isImage = item.type === "image";
              const url = isImage ? item.image_url : item.file_url;
              const DocumentIcon = getDocumentIcon(item.original_filename);

              return (
                <div
                  key={item.id}
                  className="relative min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <button
                    type="button"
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
                        : `Télécharger ${item.original_filename || "le fichier"}`
                    }
                    className="flex aspect-square w-full items-center justify-center overflow-hidden p-2 disabled:opacity-50"
                  >
                    {isImage && url ? (
                      <img
                        src={url}
                        alt={item.original_filename || "Image"}
                        className="h-full w-full object-contain"
                      />
                    ) : isImage ? (
                      <ImageIcon size={28} className="text-slate-400" />
                    ) : (
                      <DocumentIcon
                        size={30}
                        className="text-blue-600 dark:text-blue-400"
                      />
                    )}
                  </button>

                  <p
                    title={item.original_filename}
                    className="truncate px-1 pb-2 text-center text-xs text-slate-600 dark:text-zinc-300"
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

            {/* Case +X visible uniquement avant la navigation */}
            {!navigationEnabled && remainingCount > 0 && (
              <button
                type="button"
                onClick={startNavigation}
                aria-label={`Voir les ${remainingCount} fichiers suivants`}
                className="flex aspect-square items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-lg font-semibold text-slate-700 hover:bg-slate-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                +{remainingCount}
              </button>
            )}
          </div>
        </div>

        {navigationEnabled && (
          <button
            type="button"
            onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
            disabled={currentPage >= totalPages - 1}
            aria-label="Fichiers suivants"
            className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>

      {/* Dates */}
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-zinc-400">
        <span>{formatAge(group.created_at)}</span>
        <span>{formatExpiration(group.expires_at)}</span>
      </div>

      {/* Actions du groupe */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => onDownloadAll(items)}
          disabled={isDeleting}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <Download size={16} />
          Tout télécharger
        </button>

        <button
          type="button"
          onClick={() => onDeleteGroup(group)}
          disabled={deletingId !== null || isDeleting}
          aria-label="Supprimer tout le groupe"
          className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
        >
          {isDeleting ? (
            <Loader2 size={17} className="animate-spin" />
          ) : (
            <Trash2 size={17} />
          )}
        </button>
      </div>
    </article>
  );
}

export default GroupedHistoryCard;
