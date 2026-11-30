import { FileText, X } from "lucide-react";

function SelectedDocuments({ documents, removeDocument, isSending, sizeInMo }) {
  if (documents.length === 0) return null;

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-zinc-700 dark:bg-zinc-800">
      {documents.map((item) => (
        <div
          key={item.id}
          className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <FileText size={24} className="shrink-0 text-blue-600" />

          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-medium text-slate-800 dark:text-zinc-100"
              title={item.file.name}
            >
              {item.file.name}
            </p>

            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              {sizeInMo(item.file.size)} Mo
            </p>
          </div>

          <button
            type="button"
            onClick={() => removeDocument(item.id)}
            disabled={isSending}
            aria-label={`Retirer ${item.file.name}`}
            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
          >
            <X size={18} />
          </button>
        </div>
      ))}
    </div>
  );
}

export default SelectedDocuments;
