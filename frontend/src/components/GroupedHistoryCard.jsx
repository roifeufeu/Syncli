import { Download, Trash2, Loader2 } from "lucide-react";
import GroupCarousel from "./GroupCarousel";

function GroupedHistoryCard({
  group,
  formatAge,
  formatExpiration,
  formatSize,
  onOpenImage,
  onOpenVideo,
  onDownload,
  onDownloadAll,
  onDeleteItem,
  onDeleteGroup,
  deletingId,
  deletingGroupId,
}) {
  const items = group.items;
  const isDeleting = deletingGroupId === group.groupId;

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

      {/* Carrousel responsive */}
      <GroupCarousel
        items={items}
        onOpenImage={onOpenImage}
        onOpenVideo={onOpenVideo}
        onDownload={onDownload}
        onDeleteItem={onDeleteItem}
        deletingId={deletingId}
        isDeleting={isDeleting}
      />

      {/* Dates */}
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-zinc-400">
        <span>{formatAge(group.created_at)}</span>
        <span>{formatExpiration(group.expires_at)}</span>
      </div>

      {/* Actions du groupe */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-zinc-800">
        {/* Télécharger tous les fichiers */}
        <button
          type="button"
          onClick={() => onDownloadAll(items)}
          disabled={isDeleting}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <Download size={16} />
          Tout télécharger
        </button>

        {/* Supprimer le groupe */}
        <button
          type="button"
          onClick={() => onDeleteGroup(group)}
          disabled={deletingId !== null || isDeleting}
          aria-label="Supprimer tout le groupe"
          title="Supprimer le groupe"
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
