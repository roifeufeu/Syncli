import { useEffect, useState } from "react";
import {
  Database,
  Files,
  Image,
  FileText,
  Film,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

// Quota de stockage inclus dans Supabase Free.
// 1 Go décimal = 1 000 000 000 octets.
const SUPABASE_STORAGE_LIMIT = 1_000_000_000;

// Afficher les tailles de fichiers dans une unité lisible.
function formatBytes(bytes) {
  const size = Number(bytes) || 0;

  if (size < 1024) return `${size} o`;

  const units = ["Ko", "Mo", "Go", "To"];
  let value = size / 1024;
  let index = 0;

  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }

  return `${new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(value)} ${units[index]}`;
}

function SupabaseSection() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    const loadStats = async () => {
      setLoading(true);
      setError("");

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (controller.signal.aborted) return;

        if (sessionError || !session) {
          throw new Error("Session indisponible. Reconnecte-toi.");
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/admin/supabase/usage`,
          {
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
            signal: controller.signal,
          },
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            response.status === 403
              ? "Accès réservé à l'administrateur."
              : data.error || "Impossible de charger les statistiques.",
          );
        }

        if (data.success !== true) {
          throw new Error("Réponse du serveur invalide.");
        }

        if (!controller.signal.aborted) {
          setStats(data);
        }
      } catch (err) {
        if (controller.signal.aborted) return;

        setError(err.message || "Impossible de contacter le serveur.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadStats();

    return () => controller.abort();
  }, [refreshKey]);

  const totalBytes = stats?.totalBytes ?? 0;
  const totalFiles = stats?.totalFiles ?? 0;

  const hasSnapshot = Boolean(stats?.updatedAt);

  const formattedUpdatedAt = hasSnapshot
    ? new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "long",
        timeStyle: "short",
      }).format(new Date(stats.updatedAt))
    : null;

  const quotaPercentage = (totalBytes / SUPABASE_STORAGE_LIMIT) * 100;

  const quotaBarWidth = Math.min(100, quotaPercentage);

  const formattedPercentage = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(quotaPercentage);

  const images = stats?.images ?? { count: 0, bytes: 0 };
  const documents = stats?.documents ?? { count: 0, bytes: 0 };
  const videos = stats?.videos ?? { count: 0, bytes: 0 };

  const imagePercentage =
    totalBytes > 0 ? (images.bytes / totalBytes) * 100 : 0;

  const documentPercentage =
    totalBytes > 0 ? (documents.bytes / totalBytes) * 100 : 0;

  const videoPercentage =
    totalBytes > 0 ? (videos.bytes / totalBytes) * 100 : 0;

  return (
    <div className="mt-6 space-y-5">
      {/* Actualisation */}
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Données de tous les comptes Syncli
          </p>

          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Actualisation automatique toutes les 12 heures
          </p>

          {hasSnapshot && (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Dernier relevé : {formattedUpdatedAt}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Actualiser
        </button>
      </div>

      {/* Erreur */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          <AlertCircle size={19} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Chargement initial */}
      {loading && !stats && (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
          Chargement des statistiques...
        </p>
      )}

      {stats && !hasSnapshot && !loading && (
        <div className="rounded-xl border border-slate-200 p-6 text-center dark:border-zinc-700">
          <Database size={28} className="mx-auto mb-3 text-slate-400" />

          <p className="font-medium text-slate-900 dark:text-zinc-50">
            Aucun relevé disponible
          </p>

          <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
            Les statistiques seront disponibles après la première exécution de
            la maintenance automatique.
          </p>
        </div>
      )}

      {stats && hasSnapshot && (
        <>
          {/* Statistiques principales */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-zinc-700 dark:bg-zinc-800/50">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500 dark:text-zinc-400">
                  Stockage utilisé par Syncli
                </p>
                <Database
                  size={20}
                  className="text-blue-600 dark:text-blue-400"
                />
              </div>

              <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-zinc-50">
                {formatBytes(totalBytes)}
                <span className="ml-2 text-sm font-normal text-slate-500 dark:text-zinc-400">
                  / 1 Go
                </span>
              </p>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${quotaBarWidth}%` }}
                />
              </div>

              <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                {formattedPercentage} % du quota Free
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-zinc-700 dark:bg-zinc-800/50">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500 dark:text-zinc-400">
                  Fichiers stockés
                </p>
                <Files size={20} className="text-blue-600 dark:text-blue-400" />
              </div>

              <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-zinc-50">
                {totalFiles}
              </p>
            </div>
          </div>

          {/* Répartition */}
          <div className="rounded-xl border border-slate-200 p-5 dark:border-zinc-700">
            <h3 className="mb-5 font-semibold text-slate-900 dark:text-zinc-50">
              Répartition du stockage
            </h3>

            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Image
                      size={18}
                      className="text-blue-600 dark:text-blue-400"
                    />
                    <span className="text-sm font-medium">Images</span>
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      ({images.count})
                    </span>
                  </div>

                  <span className="text-sm font-medium">
                    {formatBytes(images.bytes)}
                  </span>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${imagePercentage}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FileText
                      size={18}
                      className="text-blue-600 dark:text-blue-400"
                    />
                    <span className="text-sm font-medium">Documents</span>
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      ({documents.count})
                    </span>
                  </div>

                  <span className="text-sm font-medium">
                    {formatBytes(documents.bytes)}
                  </span>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${documentPercentage}%` }}
                  />
                </div>
              </div>

              {/* Vidéos */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Film
                      size={18}
                      className="text-blue-600 dark:text-blue-400"
                    />
                    <span className="text-sm font-medium">Vidéos</span>
                    <span className="text-xs text-slate-500 dark:text-zinc-400">
                      ({videos.count})
                    </span>
                  </div>

                  <span className="text-sm font-medium">
                    {formatBytes(videos.bytes)}
                  </span>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${videoPercentage}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Statistiques calculées à partir des fichiers référencés dans Syncli,
            y compris ceux en attente de nettoyage. Les fichiers orphelins et
            les textes ne sont pas inclus dans le volume de stockage affiché.
          </p>
        </>
      )}
    </div>
  );
}

export default SupabaseSection;
