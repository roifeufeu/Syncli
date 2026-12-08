import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  FileArchive,
  FileSpreadsheet,
  Presentation,
  Download,
  Pencil,
  Check,
  X,
  FileText,
  Image as ImageIcon,
  Video,
  Play,
  Trash2,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import HistoryImageViewer from "./HistoryImageViewer";
import HistoryVideoViewer from "./HistoryVideoViewer";
import GroupedHistoryCard from "./GroupedHistoryCard";
import { groupHistoryItems } from "../lib/groupHistory";

function expirationLabel(expiresAt) {
  if (!expiresAt) return null;

  const difference = new Date(expiresAt).getTime() - Date.now();

  if (!Number.isFinite(difference)) return null;
  if (difference <= 0) return "Expiré";

  if (difference < 60 * 60 * 1000) {
    return `Expire dans ${Math.ceil(difference / 60000)} min`;
  }

  if (difference < 24 * 60 * 60 * 1000) {
    return `Expire dans ${Math.ceil(difference / 3600000)} h`;
  }
  return `Expire dans ${Math.min(7, Math.ceil(difference / 86400000))} j`;
}

function ageLabel(createdAt) {
  const elapsed = Date.now() - new Date(createdAt).getTime();

  if (!Number.isFinite(elapsed)) return "Date inconnue";
  if (elapsed < 60000) return "À l'instant";

  if (elapsed < 3600000) {
    return `Il y a ${Math.floor(elapsed / 60000)} min`;
  }

  if (elapsed < 86400000) {
    return `Il y a ${Math.floor(elapsed / 3600000)} h`;
  }

  return `Il y a ${Math.floor(elapsed / 86400000)} j`;
}

function sizeLabel(bytes) {
  if (typeof bytes !== "number") return null;

  if (bytes < 1024) {
    return `${bytes} o`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toLocaleString("fr-FR", {
      maximumFractionDigits: 1,
    })} Ko`;
  }

  return `${(bytes / (1024 * 1024)).toLocaleString("fr-FR", {
    maximumFractionDigits: 1,
  })} Mo`;
}

function ClipboardHistory({ refreshKey, onItemsChange, storageUserId }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [expandedIds, setExpandedIds] = useState([]);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const deletingRef = useRef(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deletingGroupId, setDeletingGroupId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [draftText, setDraftText] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [previewVideo, setPreviewVideo] = useState(null);

  // Partager les éléments avec App pour calculer le stockage localement.
  useEffect(() => {
    onItemsChange?.({
      userId: storageUserId,
      items: loading || loadError ? null : items,
    });
  }, [items, loading, loadError, onItemsChange, storageUserId]);

  useEffect(() => {
    let active = true;
    let deletionChannel = null;

    const startDeletionSync = async () => {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (!active) return;

      if (error || !session) {
        console.warn("[Broadcast] Session indisponible");
        return;
      }

      // Authentification pour les canaux privés.
      await supabase.realtime.setAuth(session.access_token);

      if (!active) return;

      deletionChannel = supabase
        .channel(`syncli:deletions:${session.user.id}`, {
          config: {
            private: true,
          },
        })
        .on("broadcast", { event: "item_deleted" }, ({ payload }) => {
          if (!active) return;

          const deletedId = payload?.id;

          if (deletedId === undefined || deletedId === null) {
            return;
          }

          console.log("[Broadcast] Élément supprimé :", deletedId);

          setItems((previousItems) =>
            previousItems.filter(
              (item) => String(item.id) !== String(deletedId),
            ),
          );
        })
        .subscribe((status, subscribeError) => {
          console.log("[Broadcast] Statut :", status);

          if (subscribeError) {
            console.error("[Broadcast] Erreur :", subscribeError);
          }
        });
    };

    void startDeletionSync();

    return () => {
      active = false;

      if (deletionChannel) {
        void supabase.removeChannel(deletionChannel);
      }
    };
  }, []);

  useEffect(() => {
    if (message !== "Élément supprimé") return;

    const timeout = setTimeout(() => {
      setMessage("");
    }, 3000);

    return () => clearTimeout(timeout);
  }, [message]);

  const loadHistory = useCallback(async () => {
    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) {
        throw new Error("Impossible de vérifier la session.");
      }

      if (!session) {
        setItems([]);
        throw new Error("Tu dois être connecté pour consulter l'historique.");
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/items/history`,
        {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        },
      );

      const data = await response.json();

      if (response.status === 401) {
        throw new Error(
          "Session expirée ou invalide. Déconnecte-toi puis reconnecte-toi.",
        );
      }

      if (!response.ok) {
        throw new Error(data.error || "Impossible de charger l'historique.");
      }

      const now = Date.now();

      const validItems = data.items.filter(
        (item) => !item.expires_at || new Date(item.expires_at).getTime() > now,
      );

      setItems(validItems);
      setLoadError("");
    } catch (error) {
      if (error instanceof TypeError) {
        setLoadError(
          "Impossible de contacter le serveur. Vérifie ta connexion puis réessaie.",
        );
      } else {
        setLoadError(error.message || "Impossible de charger l'historique.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = setTimeout(() => {
      void loadHistory();
    }, 0);

    return () => {
      clearTimeout(initialLoad);
    };
  }, [loadHistory, refreshKey]);

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Texte copié");
    } catch {
      setMessage("Impossible de copier le texte");
    }
  };

  useEffect(() => {
    let active = true;
    let realtimeChannel = null;
    let hasSubscribed = false;

    const startRealtimeTest = async () => {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (!active) return;

      if (error || !session) {
        console.warn("[Realtime] Session indisponible");
        return;
      }

      const config = {
        schema: "public",
        table: "clipboard_items",
        filter: `user_id=eq.${session.user.id}`,
      };

      realtimeChannel = supabase
        .channel("syncli-realtime-test")

        .on(
          "postgres_changes",
          { ...config, event: "INSERT" },
          async (payload) => {
            const newItem = payload.new;

            console.log("[Realtime] Nouvel élément :", newItem.id);

            // Vérifier que l'élément appartient au compte connecté.
            if (newItem.user_id !== session.user.id) return;

            // Ignorer les types non pris en charge.
            if (!["text", "image", "file", "video"].includes(newItem.type))
              return;

            // Ignorer les éléments déjà expirés.
            if (
              newItem.expires_at &&
              new Date(newItem.expires_at).getTime() <= Date.now()
            ) {
              return;
            }

            let itemToAdd = newItem;

            // Générer les URL temporaires des fichiers.
            if (
              ["image", "file", "video"].includes(newItem.type) &&
              newItem.storage_path
            ) {
              const bucket =
                newItem.type === "image"
                  ? "clipboard-images"
                  : newItem.type === "video"
                    ? "clipboard-videos"
                    : "clipboard-files";

              const urlField =
                newItem.type === "image"
                  ? "image_url"
                  : newItem.type === "video"
                    ? "video_url"
                    : "file_url";

              const { data, error } = await supabase.storage
                .from(bucket)
                .createSignedUrl(newItem.storage_path, 3600);

              if (!active) return;

              itemToAdd = {
                ...newItem,
                [urlField]: error ? null : data.signedUrl,
              };

              if (error) {
                console.error("[Realtime] Erreur URL fichier :", error);
              }

              // Générer aussi l'URL de la miniature vidéo.
              if (newItem.type === "video") {
                let thumbnailUrl = null;

                if (newItem.thumbnail_path) {
                  const { data: thumbnailData, error: thumbnailError } =
                    await supabase.storage
                      .from("clipboard-images")
                      .createSignedUrl(newItem.thumbnail_path, 3600);

                  if (!active) return;

                  if (thumbnailError) {
                    console.error(
                      "[Realtime] Erreur URL miniature :",
                      thumbnailError,
                    );
                  } else {
                    thumbnailUrl = thumbnailData.signedUrl;
                  }
                }

                itemToAdd = {
                  ...itemToAdd,
                  thumbnail_url: thumbnailUrl,
                };
              }
            }

            if (!active) return;

            setItems((previousItems) => {
              // Éviter les doublons avec le chargement classique.
              if (previousItems.some((item) => item.id === itemToAdd.id)) {
                return previousItems;
              }

              // Respecter l'ordre chronologique.
              return [itemToAdd, ...previousItems].sort(
                (a, b) =>
                  new Date(b.created_at).getTime() -
                  new Date(a.created_at).getTime(),
              );
            });
          },
        )

        .on("postgres_changes", { ...config, event: "UPDATE" }, (payload) => {
          const updatedItem = payload.new;

          if (updatedItem.user_id !== session.user.id) return;
          if (updatedItem.type !== "text") return;

          console.log("[Realtime] Texte modifié :", updatedItem.id);

          setItems((previousItems) =>
            previousItems.map((item) =>
              item.id === updatedItem.id ? { ...item, ...updatedItem } : item,
            ),
          );
        })

        .subscribe((status, subscribeError) => {
          console.log("[Realtime] Statut :", status);

          if (subscribeError) {
            console.error("[Realtime] Erreur :", subscribeError);
          }

          if (status === "SUBSCRIBED" && active) {
            if (hasSubscribed) {
              console.log("[Realtime] Reconnexion : synchronisation");
              void loadHistory();
            }

            hasSubscribed = true;
          }
        });
    };

    void startRealtimeTest();

    return () => {
      active = false;

      if (realtimeChannel) {
        void supabase.removeChannel(realtimeChannel);
      }
    };
  }, [loadHistory]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        console.log("[Syncli] Retour sur l'onglet : actualisation");

        void loadHistory();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadHistory]);

  const downloadFile = async (imageUrl, filename) => {
    try {
      const response = await fetch(imageUrl);

      if (!response.ok) {
        throw new Error();
      }

      const blobUrl = URL.createObjectURL(await response.blob());

      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename || "image";

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(blobUrl);
    } catch {
      setMessage("Impossible de télécharger le fichier");
    }
  };

  const deleteItem = async (id) => {
    if (deletingRef.current) return;

    deletingRef.current = true;
    setDeletingId(id);

    setMessage("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) {
        setMessage("Impossible de vérifier la session. Réessaie.");
        return;
      }

      if (!session) {
        setMessage("Tu dois être connecté pour supprimer un élément");
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/items/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        },
      );

      const data = await response.json();

      if (response.status === 401) {
        setMessage(
          "Session expirée ou invalide. Déconnecte-toi puis reconnecte-toi.",
        );
        return;
      }

      if (!response.ok) {
        setMessage(data.error || "Erreur lors de la suppression");
        return;
      }

      setMessage("Élément supprimé");
      await loadHistory();

      return true;
    } catch (error) {
      if (error instanceof TypeError) {
        setMessage("Impossible de contacter le serveur. Réessaie.");
      } else {
        setMessage(error.message || "Impossible de supprimer l'élément");
      }
    } finally {
      deletingRef.current = false;
      setDeletingId(null);
    }
  };

  // Télécharger séparément tous les fichiers d'un groupe.
  const downloadGroupFiles = async (groupItems) => {
    const unavailable = groupItems.filter(
      (item) => !(item.image_url || item.file_url || item.video_url),
    );

    if (unavailable.length > 0) {
      setMessage(
        `${unavailable.length} fichier(s) indisponible(s) au téléchargement.`,
      );
    }

    for (const item of groupItems) {
      const url = item.image_url || item.file_url || item.video_url;

      if (!url) continue;

      await downloadFile(url, item.original_filename);
    }
  };

  // Supprimer tous les fichiers d'un groupe.
  const deleteGroup = async (group) => {
    if (deletingRef.current) return;

    const confirmed = window.confirm(
      `Supprimer les ${group.items.length} fichiers de ce groupe ?`,
    );

    if (!confirmed) return;

    deletingRef.current = true;
    setDeletingGroupId(group.groupId);
    setMessage("");

    let deletedCount = 0;
    let sessionExpired = false;

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error("Session indisponible. Reconnecte-toi.");
      }

      // Réutiliser la route de suppression individuelle existante.
      for (const item of group.items) {
        try {
          const response = await fetch(
            `${import.meta.env.VITE_API_URL}/items/${item.id}`,
            {
              method: "DELETE",
              headers: {
                Authorization: `Bearer ${session.access_token}`,
              },
            },
          );

          if (response.status === 401) {
            sessionExpired = true;
            break;
          }

          if (response.ok) {
            deletedCount++;
          }
        } catch (error) {
          console.error("Erreur suppression fichier du groupe :", error);
        }
      }

      await loadHistory();

      if (sessionExpired) {
        setMessage("Session expirée. Reconnecte-toi pour continuer.");
      } else if (deletedCount === group.items.length) {
        setMessage("Groupe supprimé");
      } else {
        setMessage(
          `${deletedCount}/${group.items.length} fichiers supprimés. ` +
            "Certains fichiers n'ont pas pu être supprimés.",
        );
      }
    } catch (error) {
      if (deletedCount > 0) {
        await loadHistory();
      }

      setMessage(error.message || "Impossible de supprimer le groupe.");
    } finally {
      deletingRef.current = false;
      setDeletingGroupId(null);
    }
  };

  const startEdit = (item) => {
    if (savingId !== null) return;

    setEditingId(item.id);
    setDraftText(item.text_content || "");
    setMessage("");
  };

  const cancelEdit = () => {
    if (savingId !== null) return;

    setEditingId(null);
    setDraftText("");
    setMessage("");
  };

  const saveEdit = async (id) => {
    if (savingId !== null || editingId !== id) return;

    if (!draftText.trim()) {
      setMessage("Le texte ne peut pas être vide");
      return;
    }

    setSavingId(id);
    setMessage("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        setMessage("Session indisponible. Reconnecte-toi.");
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/items/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            text: draftText,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.error || "Impossible de modifier le texte");
        return;
      }

      // Mettre à jour immédiatement l'historique local.
      setItems((previous) =>
        previous.map((item) =>
          item.id === id ? { ...item, ...data.item } : item,
        ),
      );

      setEditingId(null);
      setDraftText("");
      setMessage("Texte modifié");
    } catch {
      setMessage("Impossible de contacter le serveur");
    } finally {
      setSavingId(null);
    }
  };

  // Regrouper les fichiers avant d'appliquer les filtres.
  const visibleEntries = groupHistoryItems(items).filter((entry) => {
    if (filter === "all") return true;

    if (entry.kind === "group") {
      return entry.items.some((item) => item.type === filter);
    }

    return entry.item.type === filter;
  });

  if (loading) {
    return (
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        Chargement de l'historique...
      </p>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 dark:border-red-900/60 dark:bg-red-950/30"
      >
        <p className="text-sm text-red-700 dark:text-red-300">{loadError}</p>

        <button
          type="button"
          onClick={() => void loadHistory()}
          className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-medium text-red-700 border border-red-200 hover:bg-red-100 dark:border-red-900/60 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-zinc-800"
        >
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Titre et filtres */}
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold text-slate-900 dark:text-zinc-50">
          Vos éléments récents
        </h2>

        <div className="flex gap-2" aria-label="Filtrer l'historique">
          {[
            { value: "all", label: "Tous" },
            { value: "text", label: "Textes" },
            { value: "file", label: "Fichiers" },
            { value: "image", label: "Images" },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilter(option.value)}
              aria-pressed={filter === option.value}
              className={
                filter === option.value
                  ? "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
                  : "rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          {loadError}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="mb-4 text-sm text-slate-600 dark:text-zinc-300"
        >
          {message}
        </p>
      )}

      {visibleEntries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          Aucun élément à afficher.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleEntries.map((entry) => {
            // Affichage d'un groupe.
            if (entry.kind === "group") {
              return (
                <GroupedHistoryCard
                  key={entry.id}
                  group={entry}
                  formatAge={ageLabel}
                  formatExpiration={expirationLabel}
                  formatSize={sizeLabel}
                  onOpenImage={setPreviewImage}
                  onOpenVideo={setPreviewVideo}
                  onDownload={downloadFile}
                  onDownloadAll={downloadGroupFiles}
                  onDeleteItem={deleteItem}
                  onDeleteGroup={deleteGroup}
                  deletingId={deletingId}
                  deletingGroupId={deletingGroupId}
                />
              );
            }

            // Affichage classique pour les éléments individuels.
            const item = entry.item;
            const isExpanded = expandedIds.includes(item.id);
            const text = item.text_content || "";

            const extension = (item.original_filename || "")
              .split(".")
              .pop()
              .toLowerCase();

            const DocumentIcon =
              extension === "zip"
                ? FileArchive
                : ["xls", "xlsx", "csv"].includes(extension)
                  ? FileSpreadsheet
                  : ["ppt", "pptx"].includes(extension)
                    ? Presentation
                    : FileText;

            const isLong = text.length > 120 || text.split(/\r?\n/).length > 3;

            return (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                {/* Carte TEXTE */}
                {item.type === "text" ? (
                  <>
                    <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
                      <FileText size={17} className="text-blue-600" />
                      Texte
                    </div>

                    {editingId === item.id ? (
                      <textarea
                        value={draftText}
                        onChange={(event) => setDraftText(event.target.value)}
                        disabled={savingId !== null}
                        rows={6}
                        autoFocus
                        className="w-full resize-y rounded-lg border border-blue-300 bg-white p-3 font-mono text-sm leading-6 text-slate-800 outline-none focus:ring-4 focus:ring-blue-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
                      />
                    ) : (
                      <>
                        <pre
                          className={`rounded-lg bg-slate-50 p-3 font-mono text-sm leading-6 whitespace-pre-wrap break-words text-slate-800 dark:bg-zinc-800 dark:text-zinc-100 ${
                            isExpanded
                              ? "max-h-96 overflow-y-auto"
                              : "line-clamp-3 overflow-hidden"
                          }`}
                        >
                          {text}
                        </pre>

                        {isLong && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((previous) =>
                                isExpanded
                                  ? previous.filter((id) => id !== item.id)
                                  : [...previous, item.id],
                              )
                            }
                            className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                            aria-expanded={isExpanded}
                          >
                            {isExpanded ? (
                              <ChevronUp size={16} />
                            ) : (
                              <ChevronDown size={16} />
                            )}

                            {isExpanded ? "Voir moins" : "Voir plus"}
                          </button>
                        )}
                      </>
                    )}
                  </>
                ) : item.type === "image" ? (
                  /* Carte IMAGE */
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    {/* Miniature */}
                    <div className="flex h-48 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-zinc-800 sm:h-32 sm:w-44">
                      {item.image_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(item)}
                          aria-label={`Agrandir ${item.original_filename || "l'image"}`}
                          className="flex h-full w-full cursor-pointer items-center justify-center"
                        >
                          <img
                            src={item.image_url}
                            alt={item.original_filename || "Image"}
                            className="h-full w-full object-contain"
                          />
                        </button>
                      ) : (
                        <ImageIcon
                          size={32}
                          className="text-slate-400 dark:text-zinc-500"
                        />
                      )}
                    </div>

                    {/* Informations image */}
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-medium text-slate-900 dark:text-zinc-100">
                        {item.original_filename || "Image"}
                      </p>

                      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                        {sizeLabel(item.file_size)}
                      </p>

                      {!item.image_url && (
                        <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
                          Aperçu indisponible
                        </p>
                      )}

                      {/* Dates et actions image */}
                      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-zinc-800 sm:mt-3 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:border-t-0 sm:pt-0">
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                          <span>{ageLabel(item.created_at)}</span>
                          <span>{expirationLabel(item.expires_at)}</span>
                        </div>

                        <div className="mt-3 flex items-center gap-2 sm:mt-0">
                          {item.image_url && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadFile(
                                  item.image_url,
                                  item.original_filename,
                                )
                              }
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                            >
                              <Download size={16} />
                              Télécharger
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={deletingId !== null}
                            onClick={() => deleteItem(item.id)}
                            aria-label="Supprimer l'élément"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            {deletingId === item.id ? (
                              <Loader2 size={17} className="animate-spin" />
                            ) : (
                              <Trash2 size={17} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : item.type === "video" ? (
                  /* Carte VIDÉO */
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    {/* Miniature générée à partir de la vidéo */}

                    {/* Miniature vidéo cliquable */}
                    <button
                      type="button"
                      onClick={() => setPreviewVideo(item)}
                      disabled={!item.video_url}
                      aria-label={`Lire ${item.original_filename || "la vidéo"}`}
                      className="relative flex h-48 w-full shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-slate-100 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70 sm:h-32 sm:w-44 dark:bg-zinc-800"
                    >
                      {item.thumbnail_url ? (
                        <>
                          <img
                            src={item.thumbnail_url}
                            alt={`Miniature de ${item.original_filename || "la vidéo"}`}
                            loading="lazy"
                            className="h-full w-full object-contain"
                          />

                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45 shadow-sm backdrop-blur-[1px]">
                              <Play
                                size={20}
                                className="ml-0.5 text-white"
                                fill="currentColor"
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-black/15 dark:bg-black/25">
                            <Video
                              size={30}
                              className="text-blue-600 dark:text-blue-400"
                            />
                          </div>
                        </div>
                      )}
                    </button>

                    {/* Informations de la vidéo */}
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-medium text-slate-900 dark:text-zinc-100">
                        {item.original_filename || "Vidéo"}
                      </p>

                      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                        MP4 · {sizeLabel(item.file_size)}
                      </p>

                      {/* Dates et actions */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                          <span>{ageLabel(item.created_at)}</span>
                          <span>{expirationLabel(item.expires_at)}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              downloadFile(
                                item.video_url,
                                item.original_filename,
                              )
                            }
                            disabled={!item.video_url}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                          >
                            <Download size={16} />
                            Télécharger
                          </button>

                          <button
                            type="button"
                            disabled={deletingId !== null}
                            onClick={() => deleteItem(item.id)}
                            aria-label="Supprimer la vidéo"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            {deletingId === item.id ? (
                              <Loader2 size={17} className="animate-spin" />
                            ) : (
                              <Trash2 size={17} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Carte FICHIER */
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    {/* Icône du document */}
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/40">
                      <DocumentIcon
                        size={36}
                        className="text-blue-600 dark:text-blue-400"
                      />
                    </div>

                    {/* Informations */}
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-medium text-slate-900 dark:text-zinc-100">
                        {item.original_filename || "Fichier"}
                      </p>

                      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                        {extension.toUpperCase()} · {sizeLabel(item.file_size)}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        {/* Dates */}
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                          <span>{ageLabel(item.created_at)}</span>
                          <span>{expirationLabel(item.expires_at)}</span>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              downloadFile(
                                item.file_url,
                                item.original_filename,
                              )
                            }
                            disabled={!item.file_url}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                          >
                            <Download size={16} />
                            Télécharger
                          </button>

                          <button
                            type="button"
                            disabled={deletingId !== null}
                            onClick={() => deleteItem(item.id)}
                            aria-label="Supprimer le fichier"
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            {deletingId === item.id ? (
                              <Loader2 size={17} className="animate-spin" />
                            ) : (
                              <Trash2 size={17} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Dates et actions TEXTE */}

                {item.type === "text" && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3 dark:border-zinc-800 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
                      <span>{ageLabel(item.created_at)}</span>

                      <span>{expirationLabel(item.expires_at)}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {editingId === item.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            disabled={savingId !== null || !draftText.trim()}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            {savingId === item.id ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : (
                              <Check size={16} />
                            )}
                            Enregistrer
                          </button>

                          <button
                            type="button"
                            onClick={cancelEdit}
                            disabled={savingId !== null}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                          >
                            <X size={16} />
                            Annuler
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            disabled={savingId !== null}
                            aria-label="Modifier le texte"
                            title="Modifier le texte"
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                          >
                            <Pencil size={16} />
                          </button>

                          {/* Tes boutons Copier et Supprimer existants */}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => copyText(text)}
                        aria-label="Copier le texte"
                        title="Copier le texte"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                      >
                        <Copy size={16} />
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteItem(item.id)}
                        disabled={deletingId !== null}
                        aria-label="Supprimer l'élément"
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        {deletingId === item.id ? (
                          <Loader2 size={17} className="animate-spin" />
                        ) : (
                          <Trash2 size={17} />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Visionneuse des images de l'historique */}
      <HistoryImageViewer
        image={previewImage}
        onClose={() => setPreviewImage(null)}
        onDownload={downloadFile}
        onDelete={async (id) => {
          if (!window.confirm("Supprimer cette image ?")) return;

          const deleted = await deleteItem(id);

          if (deleted) {
            setPreviewImage(null);
          }
        }}
        deletingId={deletingId}
      />

      {/* Visionneuse des vidéos de l'historique */}
      <HistoryVideoViewer
        video={previewVideo}
        onClose={() => setPreviewVideo(null)}
        onDownload={downloadFile}
      />
    </div>
  );
}

export default ClipboardHistory;
