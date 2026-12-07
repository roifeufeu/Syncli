import { X, Video } from "lucide-react";

function SelectedVideos({ videos, removeVideo, isSending, sizeInMo }) {
  if (videos.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Video size={18} className="text-blue-600 dark:text-blue-400" />

        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
          Vidéos sélectionnées ({videos.length})
        </h3>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {videos.map((item) => (
          <div
            key={item.id}
            className="relative w-[min(75vw,24rem)] shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-zinc-700 dark:bg-zinc-800"
          >
            <video
              src={item.previewUrl}
              controls
              preload="metadata"
              playsInline
              className="aspect-video w-full rounded-lg bg-black object-contain"
            />

            <button
              type="button"
              onClick={() => removeVideo(item.id)}
              disabled={isSending}
              aria-label={`Retirer ${item.file.name}`}
              className="absolute right-5 top-5 rounded-full bg-slate-900/80 p-2 text-white transition hover:bg-slate-900 disabled:opacity-60"
            >
              <X size={17} />
            </button>

            <div className="mt-3 min-w-0">
              <p
                className="truncate text-sm font-medium text-slate-800 dark:text-zinc-100"
                title={item.file.name}
              >
                {item.file.name}
              </p>

              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                MP4 · {sizeInMo(item.file.size)} Mo
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default SelectedVideos;
