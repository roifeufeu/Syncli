import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { supabase } from "../lib/supabase";
import { ImagePlus, FileUp, Video, Send, X } from "lucide-react";
import {
  saveGoogleDraft,
  loadGoogleDraft,
  clearGoogleDraft,
} from "../lib/oauthDraft";

import { sendUploadBatch } from "../lib/uploadBatch";

import SelectedDocuments from "./SelectedDocuments";
import SelectedVideos from "./SelectedVideos";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 10;
const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

const MAX_DOCUMENT_SIZE = 20 * 1000 * 1000;

const ALLOWED_DOCUMENT_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
  "zip",
];

// Vidéos MP4 : 50 Mo maximum.
const MAX_VIDEO_SIZE = 50 * 1000 * 1000;
const ALLOWED_VIDEO_TYPE = "video/mp4";

function SendClipboard({
  onItemAdded,
  isAuthenticated = true,
  onAuthRequired,
  draftRef,
}) {
  const [text, setText] = useState("");
  const [images, setImages] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [videos, setVideos] = useState([]);
  const [message, setMessage] = useState(() => {
    const params = new URLSearchParams(window.location.search);

    return params.has("shareError")
      ? "Impossible de recevoir les fichiers partagés."
      : "";
  });
  const [isSending, setIsSending] = useState(false);
  const [draftReady, setDraftReady] = useState(false);

  const fileInputRef = useRef(null);
  const sendingRef = useRef(false);
  const imagesRef = useRef([]);
  const documentsRef = useRef([]);
  const videosRef = useRef([]);
  const selectionOrderRef = useRef(0);
  const documentInputRef = useRef(null);
  const videoInputRef = useRef(null);

  useImperativeHandle(
    draftRef,
    () => ({
      saveGoogleDraft: () =>
        saveGoogleDraft({
          text,
          images: imagesRef.current,
          documents: documentsRef.current,
          videos: videosRef.current,
        }),
    }),
    [text],
  );

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragCounterRef = useRef(0);

  const [previewId, setPreviewId] = useState(null);

  const galleryRef = useRef(null);

  const dragRef = useRef({
    pressed: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const ignoreNextClickRef = useRef(false);

  const updateImages = useCallback((nextImages) => {
    imagesRef.current = nextImages;
    setImages(nextImages);
  }, []);

  const updateDocuments = useCallback((nextDocuments) => {
    documentsRef.current = nextDocuments;
    setDocuments(nextDocuments);
  }, []);

  const updateVideos = useCallback((nextVideos) => {
    videosRef.current = nextVideos;
    setVideos(nextVideos);
  }, []);

  useEffect(() => {
    let active = true;

    const restoreDraft = async () => {
      try {
        const draft = await loadGoogleDraft();

        if (!active || !draft) return;

        // Restaurer le texte.
        if (draft.text) {
          setText((current) => current || draft.text);
        }

        // Restaurer les images et leurs prévisualisations.
        if (draft.images?.length && imagesRef.current.length === 0) {
          const restoredImages = draft.images.map(
            ({ id, file, selectionOrder }) => ({
              id,
              file,
              selectionOrder,
              previewUrl: URL.createObjectURL(file),
            }),
          );

          updateImages(restoredImages);
        }

        // Restaurer les documents.
        if (draft.documents?.length && documentsRef.current.length === 0) {
          const restoredDocuments = draft.documents.map(
            ({ id, file, selectionOrder }) => ({
              id,
              file,
              selectionOrder,
            }),
          );

          updateDocuments(restoredDocuments);
        }

        // Restaurer les vidéos et recréer leurs aperçus locaux.
        if (draft.videos?.length && videosRef.current.length === 0) {
          const restoredVideos = draft.videos.map(
            ({ id, file, selectionOrder }) => ({
              id,
              file,
              selectionOrder,
              previewUrl: URL.createObjectURL(file),
            }),
          );

          updateVideos(restoredVideos);
        }

        // Préserver l'ordre pour les fichiers ajoutés après connexion.
        const allDraftItems = [
          ...(draft.images ?? []),
          ...(draft.documents ?? []),
          ...(draft.videos ?? []),
        ];

        selectionOrderRef.current = Math.max(
          selectionOrderRef.current,
          ...allDraftItems.map((item, index) =>
            Number.isInteger(item.selectionOrder)
              ? item.selectionOrder + 1
              : index + 1,
          ),
        );

        // Le brouillon a été récupéré : supprimer la copie temporaire.
        await clearGoogleDraft();

        if (active) {
          setMessage("Brouillon restauré. Vous pouvez maintenant l'envoyer.");
        }
      } catch (error) {
        console.error("[Syncli] Restauration du brouillon :", error);

        if (active) {
          setMessage("Impossible de restaurer le brouillon sauvegardé.");
        }
      } finally {
        if (active) {
          setDraftReady(true);
        }
      }
    };

    void restoreDraft();

    return () => {
      active = false;
    };
  }, [updateImages, updateDocuments, updateVideos]);

  const chooseDocument = () => {
    documentInputRef.current?.click();
  };

  const addDocuments = useCallback(
    (files) => {
      if (sendingRef.current || files.length === 0) return;

      const previous = documentsRef.current;

      if (
        imagesRef.current.length +
          previous.length +
          videosRef.current.length +
          files.length >
        MAX_FILES
      ) {
        setMessage(`Vous pouvez sélectionner ${MAX_FILES} éléments maximum.`);
        return;
      }

      const invalid = files.find((file) => {
        const extension = file.name.split(".").pop().toLowerCase();
        return !ALLOWED_DOCUMENT_EXTENSIONS.includes(extension);
      });

      if (invalid) {
        setMessage(`Format de fichier non autorisé : ${invalid.name}`);
        return;
      }

      const tooLarge = files.find((file) => file.size > MAX_DOCUMENT_SIZE);

      if (tooLarge) {
        setMessage(
          `Fichier trop volumineux : ${tooLarge.name} (20 Mo maximum).`,
        );
        return;
      }

      const newDocuments = files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        selectionOrder: selectionOrderRef.current++,
      }));

      updateDocuments([...previous, ...newDocuments]);
      setMessage("");
    },
    [updateDocuments],
  );

  const handleDocumentChange = (event) => {
    addDocuments(Array.from(event.target.files || []));
    event.target.value = "";
  };

  const removeDocument = (id) => {
    if (sendingRef.current) return;

    updateDocuments(documentsRef.current.filter((item) => item.id !== id));
    setMessage("");
  };

  const clearDocuments = () => {
    if (sendingRef.current) return;

    updateDocuments([]);

    if (documentInputRef.current) {
      documentInputRef.current.value = "";
    }

    setMessage("");
  };

  // Libérer les URL de prévisualisation à la fermeture.

  // Ouvrir le sélecteur de vidéos.
  const chooseVideo = () => {
    videoInputRef.current?.click();
  };

  // Ajouter des vidéos à la sélection existante.
  const addVideos = useCallback(
    (files) => {
      if (sendingRef.current || files.length === 0) return;

      const previous = videosRef.current;

      // Même limite globale que pour les images et documents.
      const currentCount =
        imagesRef.current.length +
        documentsRef.current.length +
        previous.length;

      if (currentCount + files.length > MAX_FILES) {
        setMessage(`Vous pouvez sélectionner ${MAX_FILES} éléments maximum.`);
        return;
      }

      // Accepter uniquement les fichiers MP4.
      const invalid = files.find((file) => {
        const extension = file.name.split(".").pop().toLowerCase();

        return extension !== "mp4" || file.type !== ALLOWED_VIDEO_TYPE;
      });

      if (invalid) {
        setMessage(
          `Format vidéo non autorisé : ${invalid.name} (MP4 uniquement).`,
        );
        return;
      }

      // Vérifier la taille de chaque vidéo.
      const tooLarge = files.find((file) => file.size > MAX_VIDEO_SIZE);

      if (tooLarge) {
        setMessage(
          `Vidéo trop volumineuse : ${tooLarge.name} (50 Mo maximum).`,
        );
        return;
      }

      // Créer les aperçus locaux.
      const newVideos = files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        selectionOrder: selectionOrderRef.current++,
      }));

      updateVideos([...previous, ...newVideos]);
      setMessage("");
    },
    [updateVideos],
  );

  // Sélection depuis le bouton Vidéos.
  const handleVideoChange = (event) => {
    addVideos(Array.from(event.target.files || []));
    event.target.value = "";
  };

  // Retirer une vidéo sélectionnée.
  const removeVideo = (id) => {
    if (sendingRef.current) return;

    const removed = videosRef.current.find((item) => item.id === id);

    if (removed) {
      URL.revokeObjectURL(removed.previewUrl);
    }

    updateVideos(videosRef.current.filter((item) => item.id !== id));

    setMessage("");
  };

  // Vider la sélection des vidéos.
  const clearVideos = () => {
    if (sendingRef.current) return;

    videosRef.current.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
    });

    updateVideos([]);

    if (videoInputRef.current) {
      videoInputRef.current.value = "";
    }

    setMessage("");
  };

  // Libérer les aperçus locaux à la fermeture.
  useEffect(() => {
    return () => {
      imagesRef.current.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
      });

      videosRef.current.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  useEffect(() => {
    if (
      ![
        "Texte enregistré",
        "Image enregistrée",
        "Images enregistrées",
      ].includes(message)
    ) {
      return;
    }

    const timeout = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timeout);
  }, [message]);

  const chooseImage = () => {
    fileInputRef.current?.click();
  };

  // Logique commune de sélection des images.
  // Elle pourra être réutilisée pour le drop et Ctrl+V.
  const addImages = useCallback(
    (files) => {
      if (sendingRef.current || files.length === 0) return;

      const previous = imagesRef.current;

      if (
        previous.length +
          documentsRef.current.length +
          videosRef.current.length +
          files.length >
        MAX_FILES
      ) {
        setMessage(`Vous pouvez sélectionner ${MAX_FILES} éléments maximum.`);
        return;
      }

      const invalid = files.find(
        (file) => !ALLOWED_IMAGE_TYPES.includes(file.type),
      );

      if (invalid) {
        setMessage(
          `Format non autorisé : ${invalid.name} (JPG, PNG, WebP ou GIF).`,
        );
        return;
      }

      const tooLarge = files.find((file) => file.size > MAX_IMAGE_SIZE);

      if (tooLarge) {
        setMessage(
          `Image trop volumineuse : ${tooLarge.name} (10 Mo maximum par image).`,
        );
        return;
      }

      const newImages = files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        selectionOrder: selectionOrderRef.current++,
      }));

      updateImages([...previous, ...newImages]);
      setMessage("");
    },
    [updateImages],
  );

  useEffect(() => {
    const handlePaste = (event) => {
      if (sendingRef.current || event.defaultPrevented) return;

      // Récupérer les images présentes dans le presse-papiers.
      const pastedImages = Array.from(event.clipboardData?.items || [])
        .filter(
          (item) => item.kind === "file" && item.type.startsWith("image/"),
        )
        .map((item) => item.getAsFile())
        .filter(Boolean);

      // Si aucune image n'est présente,
      // laisser fonctionner le collage de texte normalement.
      if (pastedImages.length === 0) return;

      event.preventDefault();

      // Réutiliser nos validations existantes.
      addImages(pastedImages);
    };

    window.addEventListener("paste", handlePaste);

    return () => {
      window.removeEventListener("paste", handlePaste);
    };
  }, [addImages]);

  const handleImageChange = (event) => {
    addImages(Array.from(event.target.files || []));
    event.target.value = "";
  };

  // Vérifier que le glissement contient des fichiers.
  const isFileDrag = (event) => {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  };

  const handleDragEnter = (event) => {
    if (!isFileDrag(event)) return;

    event.preventDefault();

    if (sendingRef.current) return;

    dragCounterRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (event) => {
    if (!isFileDrag(event)) return;

    event.preventDefault();

    event.dataTransfer.dropEffect = sendingRef.current ? "none" : "copy";
  };

  const handleDragLeave = (event) => {
    if (!isFileDrag(event)) return;

    event.preventDefault();

    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);

    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const addFiles = useCallback(
    (droppedFiles) => {
      if (sendingRef.current) return;

      if (droppedFiles.length === 0) return;

      // Vérifier la limite globale des trois catégories.
      const currentCount =
        imagesRef.current.length +
        documentsRef.current.length +
        videosRef.current.length;

      if (currentCount + droppedFiles.length > MAX_FILES) {
        setMessage(`Vous pouvez sélectionner ${MAX_FILES} éléments maximum.`);
        return;
      }

      // Valider tous les fichiers avant de modifier la sélection.
      for (const file of droppedFiles) {
        const extension = file.name.split(".").pop().toLowerCase();

        if (file.type.startsWith("image/")) {
          // Images : JPG, PNG, WebP et GIF.
          if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
            setMessage(`Format d'image non autorisé : ${file.name}`);
            return;
          }

          if (file.size > MAX_IMAGE_SIZE) {
            setMessage(
              `Image trop volumineuse : ${file.name} (10 Mo maximum).`,
            );
            return;
          }
        } else if (extension === "mp4" || file.type.startsWith("video/")) {
          // Vidéos : MP4 uniquement.
          if (extension !== "mp4" || file.type !== ALLOWED_VIDEO_TYPE) {
            setMessage(
              `Format vidéo non autorisé : ${file.name} (MP4 uniquement).`,
            );
            return;
          }

          if (file.size > MAX_VIDEO_SIZE) {
            setMessage(
              `Vidéo trop volumineuse : ${file.name} (50 Mo maximum).`,
            );
            return;
          }
        } else {
          // Documents classiques.
          if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(extension)) {
            setMessage(`Format de fichier non autorisé : ${file.name}`);
            return;
          }

          if (file.size > MAX_DOCUMENT_SIZE) {
            setMessage(
              `Fichier trop volumineux : ${file.name} (20 Mo maximum).`,
            );
            return;
          }
        }
      }

      // Ajouter les fichiers dans l'ordre exact du dépôt.
      for (const file of droppedFiles) {
        const extension = file.name.split(".").pop().toLowerCase();

        if (file.type.startsWith("image/")) {
          addImages([file]);
        } else if (extension === "mp4") {
          addVideos([file]);
        } else {
          addDocuments([file]);
        }
      }
    },
    [addImages, addVideos, addDocuments],
  );

  const handleDrop = (event) => {
    if (!isFileDrag(event)) return;

    event.preventDefault();

    dragCounterRef.current = 0;
    setIsDraggingFiles(false);

    addFiles(Array.from(event.dataTransfer.files));
  };

  useEffect(() => {
    if (!draftReady || isSending) return;

    const url = new URL(window.location.href);

    const shareId = url.searchParams.get("shared");
    const shareError = url.searchParams.get("shareError");

    let active = true;

    const cleanUrl = () => {
      url.searchParams.delete("shared");
      url.searchParams.delete("shareError");

      window.history.replaceState(window.history.state, "", url.href);
    };

    if (shareError) {
      cleanUrl();
      return;
    }

    if (!shareId) return;

    const restoreSharedFiles = async () => {
      try {
        const cache = await caches.open("syncli-shared-files");

        const cacheKey = new URL(
          `/__syncli-share/${encodeURIComponent(shareId)}`,
          window.location.origin,
        ).href;

        const response = await cache.match(cacheKey);

        if (!active) return;

        if (!response) {
          setMessage("Les fichiers partagés sont indisponibles.");
          cleanUrl();
          return;
        }

        const formData = await response.formData();

        const files = formData
          .getAll("files")
          .filter((file) => file instanceof File);

        if (!active || sendingRef.current) return;

        if (files.length === 0) {
          setMessage("Aucun fichier reçu.");
        } else {
          // Réutiliser la validation habituelle.
          addFiles(files);
        }

        // Éviter de restaurer le partage une seconde fois.
        cleanUrl();

        // Supprimer la copie locale temporaire.
        await cache.delete(cacheKey);
      } catch (error) {
        console.error("[Syncli] Réception du partage :", error);

        if (active) {
          setMessage("Impossible de récupérer les fichiers. Réessaie.");
        }
      }
    };

    void restoreSharedFiles();

    return () => {
      active = false;
    };
  }, [draftReady, isSending, addFiles]);

  const removeImage = (id) => {
    if (sendingRef.current) return;

    setPreviewId((current) => (current === id ? null : current));

    const removed = imagesRef.current.find((item) => item.id === id);

    if (removed) {
      URL.revokeObjectURL(removed.previewUrl);
    }

    updateImages(imagesRef.current.filter((item) => item.id !== id));

    setMessage("");
  };

  const clearImages = () => {
    imagesRef.current.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
    });

    updateImages([]);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    setMessage("");
    setPreviewId(null);
  };

  // Annuler toute la sélection.
  const clearSelection = () => {
    if (sendingRef.current) return;

    clearImages();
    clearDocuments();
    clearVideos();
  };

  // Envoi de texte : comportement de la V1 conservé.
  const sendText = async () => {
    if (sendingRef.current || !text.trim()) return;

    if (!isAuthenticated) {
      onAuthRequired?.();
      return;
    }

    sendingRef.current = true;
    setIsSending(true);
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
        setMessage("Tu dois être connecté pour envoyer un texte");
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/items/text`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ text }),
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
        setMessage(data.error || "Erreur lors de l'envoi");
        return;
      }

      setText("");
      setMessage("Texte enregistré");
      onItemAdded?.();
    } catch {
      setMessage("Impossible de contacter le serveur ou de traiter sa réponse");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  // Envoi des images une par une avec notre route existante.

  // Envoi commun : images, documents ou sélection mixte.
  const sendFiles = async () => {
    if (sendingRef.current) return;

    // Réunir les fichiers en conservant leur ordre de sélection.

    const selectedFiles = [
      ...imagesRef.current.map((item) => ({
        ...item,
        kind: "image",
      })),
      ...documentsRef.current.map((item) => ({
        ...item,
        kind: "file",
      })),
      ...videosRef.current.map((item) => ({
        ...item,
        kind: "video",
      })),
    ].sort((a, b) => (a.selectionOrder ?? 0) - (b.selectionOrder ?? 0));

    if (selectedFiles.length === 0) return;

    if (!isAuthenticated) {
      onAuthRequired?.();
      return;
    }

    sendingRef.current = true;
    setIsSending(true);
    setMessage("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        setMessage("Session indisponible. Reconnecte-toi puis réessaie.");
        return;
      }

      // La logique réseau est désormais dans uploadBatch.js.
      const { queue, sentIds, failedNames, firstError, sessionExpired } =
        await sendUploadBatch(
          selectedFiles,
          session.access_token,
          import.meta.env.VITE_API_URL,
        );

      // Libérer les aperçus des images et vidéos envoyées.
      queue
        .filter(
          (item) =>
            (item.kind === "image" || item.kind === "video") &&
            sentIds.has(item.id),
        )
        .forEach((item) => {
          URL.revokeObjectURL(item.previewUrl);
        });

      // Conserver les éléments non envoyés pour un réessai.
      const remaining = queue.filter((item) => !sentIds.has(item.id));

      updateImages(remaining.filter((item) => item.kind === "image"));
      updateDocuments(remaining.filter((item) => item.kind === "file"));
      updateVideos(remaining.filter((item) => item.kind === "video"));

      if (sentIds.size > 0) {
        onItemAdded?.();
      }

      if (sessionExpired) {
        setMessage(
          `${sentIds.size} fichier(s) envoyé(s). Session expirée : reconnecte-toi pour réessayer.`,
        );
      } else if (failedNames.length > 0) {
        setMessage(
          `${sentIds.size} fichier(s) envoyé(s), ${failedNames.length} échec(s). ` +
            `${firstError}. Fichiers non envoyés : ${failedNames.join(", ")}.`,
        );
      } else {
        const onlyImages = queue.every((item) => item.kind === "image");
        const onlyVideos = queue.every((item) => item.kind === "video");

        setMessage(
          onlyImages
            ? sentIds.size === 1
              ? "Image enregistrée"
              : "Images enregistrées"
            : onlyVideos
              ? sentIds.size === 1
                ? "Vidéo enregistrée"
                : "Vidéos enregistrées"
              : sentIds.size === 1
                ? "Fichier enregistré"
                : "Fichiers enregistrés",
        );
      }
    } catch (error) {
      console.error("Erreur d'envoi :", error);
      setMessage("Impossible de traiter l'envoi des fichiers.");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const totalSize = [...images, ...documents, ...videos].reduce(
    (sum, item) => sum + item.file.size,
    0,
  );

  const selectedCount = images.length + documents.length + videos.length;

  const sendButtonLabel =
    images.length > 0 && documents.length === 0 && videos.length === 0
      ? `Envoyer ${selectedCount} image${selectedCount > 1 ? "s" : ""}`
      : videos.length > 0 && images.length === 0 && documents.length === 0
        ? `Envoyer ${selectedCount} vidéo${selectedCount > 1 ? "s" : ""}`
        : `Envoyer ${selectedCount} fichier${selectedCount > 1 ? "s" : ""}`;

  const sizeInMo = (bytes) =>
    (bytes / (1024 * 1024)).toLocaleString("fr-FR", {
      maximumFractionDigits: 2,
    });

  // Début du glissement avec la souris
  const startGalleryDrag = (event) => {
    if (event.button !== 0 || event.target.closest("[data-no-gallery-drag]")) {
      return;
    }

    const gallery = galleryRef.current;
    if (!gallery) return;

    ignoreNextClickRef.current = false;

    dragRef.current = {
      pressed: true,
      startX: event.clientX,
      startScrollLeft: gallery.scrollLeft,
      moved: false,
    };
  };

  // Déplacement horizontal de la galerie
  const moveGalleryDrag = (event) => {
    const drag = dragRef.current;
    const gallery = galleryRef.current;

    if (!drag.pressed || !gallery) return;

    const distance = event.clientX - drag.startX;

    if (Math.abs(distance) > 6) {
      drag.moved = true;
    }

    if (!drag.moved) return;

    event.preventDefault();

    ignoreNextClickRef.current = true;
    gallery.scrollLeft = drag.startScrollLeft - distance;
  };

  const stopGalleryDrag = () => {
    dragRef.current.pressed = false;
  };

  // Ouvrir une image uniquement si ce n'était pas un glissement
  const openPreview = (id) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }

    setPreviewId(id);
  };

  // Passer à l'image précédente ou suivante
  const movePreview = useCallback(
    (direction) => {
      setPreviewId((currentId) => {
        const available = imagesRef.current;

        if (available.length === 0) return null;

        const index = available.findIndex((item) => item.id === currentId);

        const currentIndex = index < 0 ? 0 : index;

        const nextIndex =
          (currentIndex + direction + available.length) % available.length;

        return available[nextIndex].id;
      });
    },
    [setPreviewId],
  );

  // Navigation au clavier dans l'aperçu agrandi
  useEffect(() => {
    if (!previewId) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setPreviewId(null);
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        movePreview(-1);
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        movePreview(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewId, movePreview]);

  const previewImage = images.find((item) => item.id === previewId);

  const previewIndex = images.findIndex((item) => item.id === previewId);

  return (
    <section
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-slate-900 dark:text-zinc-50">
          Envoyer
        </h2>

        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Transférez du texte, des images ou des fichiers entre vos appareils.
        </p>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        onChange={handleImageChange}
        disabled={isSending}
        hidden
      />

      <input
        ref={documentInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
        multiple
        onChange={handleDocumentChange}
        disabled={isSending}
        hidden
      />

      <input
        ref={videoInputRef}
        type="file"
        accept=".mp4,video/mp4"
        multiple
        onChange={handleVideoChange}
        disabled={isSending}
        hidden
      />

      <div className="relative">
        {isDraggingFiles && (
          <div className="pointer-events-none absolute inset-0 z-20 flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-blue-500 bg-blue-50 p-6 text-center dark:border-blue-500 dark:bg-blue-950/90">
            <div className="flex items-center gap-3 text-blue-600 dark:text-blue-400">
              <ImagePlus size={36} />
              <FileUp size={36} />
            </div>

            <p className="text-lg font-semibold text-blue-700 dark:text-blue-200">
              Déposez vos fichiers ici
            </p>

            <p className="text-sm text-blue-600 dark:text-blue-300">
              Images, documents et vidéos MP4
            </p>

            <p className="text-xs text-blue-500 dark:text-blue-300">
              10 éléments maximum · 10 Mo/image · 20 Mo/document · 50 Mo/vidéo
            </p>
          </div>
        )}

        {images.length === 0 &&
        documents.length === 0 &&
        videos.length === 0 ? (
          <>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Collez votre texte ici..."
              rows={7}
              disabled={isSending}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800 placeholder-slate-400 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              {/* Groupe de gauche */}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={chooseImage}
                  disabled={isSending}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <ImagePlus size={18} />
                  Images
                </button>

                <button
                  type="button"
                  onClick={chooseDocument}
                  disabled={isSending}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <FileUp size={18} />
                  Fichiers
                </button>

                <button
                  type="button"
                  onClick={chooseVideo}
                  disabled={isSending}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Video size={18} />
                  Vidéos
                </button>
              </div>

              {/* Bouton de droite */}
              <button
                type="button"
                onClick={sendText}
                disabled={isSending || !text.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                <Send size={17} />
                {isSending ? "Envoi en cours..." : "Envoyer le texte"}
              </button>
            </div>
          </>
        ) : images.length > 0 ? (
          <>
            {/* Galerie horizontale */}
            <div
              ref={galleryRef}
              onMouseDown={startGalleryDrag}
              onMouseMove={moveGalleryDrag}
              onMouseUp={stopGalleryDrag}
              onMouseLeave={stopGalleryDrag}
              className="flex cursor-grab select-none gap-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 pb-3 active:cursor-grabbing dark:border-zinc-700 dark:bg-zinc-800"
            >
              {images.map((item) => (
                <div
                  key={item.id}
                  className="relative w-[min(70vw,32rem)] shrink-0"
                >
                  {/* Image cliquable pour l'agrandir */}
                  <button
                    type="button"
                    onClick={() => openPreview(item.id)}
                    className="flex h-56 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 sm:h-64 dark:bg-zinc-900"
                    aria-label={`Agrandir ${item.file.name}`}
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      draggable={false}
                      className="pointer-events-none h-full w-full object-contain"
                    />
                  </button>

                  {/* Retirer l'image de la sélection */}
                  <button
                    type="button"
                    data-no-gallery-drag
                    onClick={() => removeImage(item.id)}
                    disabled={isSending}
                    aria-label={`Retirer ${item.file.name}`}
                    className="absolute right-2 top-2 rounded-full bg-slate-900/70 p-2 text-white transition hover:bg-slate-900 disabled:opacity-60"
                  >
                    <X size={17} />
                  </button>

                  <p
                    className="mt-2 truncate text-sm text-slate-700 dark:text-zinc-200"
                    title={item.file.name}
                  >
                    {item.file.name}
                  </p>
                </div>
              ))}
            </div>

            {/* Documents présents dans la même sélection */}
            {documents.length > 0 && (
              <div className="mt-4">
                <SelectedDocuments
                  documents={documents}
                  removeDocument={removeDocument}
                  isSending={isSending}
                  sizeInMo={sizeInMo}
                />
              </div>
            )}

            {/* Compteur et ajout */}

            {/* Vidéos présentes dans la même sélection */}
            {videos.length > 0 && (
              <div className="mt-4">
                <SelectedVideos
                  videos={videos}
                  removeVideo={removeVideo}
                  isSending={isSending}
                  sizeInMo={sizeInMo}
                />
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500 dark:text-zinc-400">
              <span>
                {selectedCount} / {MAX_FILES} éléments · {sizeInMo(totalSize)}{" "}
                Mo au total
              </span>

              {selectedCount < MAX_FILES && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={chooseImage}
                    disabled={isSending}
                    className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 disabled:opacity-60 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    <ImagePlus size={17} />
                    Ajouter des images
                  </button>

                  <button
                    type="button"
                    onClick={chooseDocument}
                    disabled={isSending}
                    className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 disabled:opacity-60 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    <FileUp size={17} />
                    Ajouter des fichiers
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={clearSelection}
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <X size={17} />
                Annuler
              </button>

              <button
                type="button"
                onClick={sendFiles}
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send size={17} />
                {isSending ? "Envoi en cours..." : sendButtonLabel}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Documents sélectionnés */}
            {documents.length > 0 && (
              <SelectedDocuments
                documents={documents}
                removeDocument={removeDocument}
                isSending={isSending}
                sizeInMo={sizeInMo}
              />
            )}

            {/* Vidéos sélectionnées */}
            {videos.length > 0 && (
              <div className={documents.length > 0 ? "mt-4" : ""}>
                <SelectedVideos
                  videos={videos}
                  removeVideo={removeVideo}
                  isSending={isSending}
                  sizeInMo={sizeInMo}
                />
              </div>
            )}

            {/* Compteur et ajout */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500 dark:text-zinc-400">
              <span>
                {selectedCount} / {MAX_FILES} éléments · {sizeInMo(totalSize)}{" "}
                Mo au total
              </span>

              {selectedCount < MAX_FILES && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={chooseImage}
                    disabled={isSending}
                    className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 disabled:opacity-60 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    <ImagePlus size={17} />
                    Ajouter des images
                  </button>

                  <button
                    type="button"
                    onClick={chooseDocument}
                    disabled={isSending}
                    className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 disabled:opacity-60 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    <FileUp size={17} />
                    Ajouter des fichiers
                  </button>

                  <button
                    type="button"
                    onClick={chooseVideo}
                    disabled={isSending}
                    className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 disabled:opacity-60 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    <Video size={17} />
                    Ajouter des vidéos
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={clearSelection}
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <X size={17} />
                Annuler
              </button>

              <button
                type="button"
                onClick={sendFiles}
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send size={17} />
                {isSending ? "Envoi en cours..." : sendButtonLabel}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Aperçu agrandi */}

      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setPreviewId(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Prévisualisation agrandie"
            className="flex w-full max-w-5xl flex-col gap-4"
          >
            {/* Barre supérieure */}
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-medium">
                Image {previewIndex + 1} sur {images.length}
              </span>

              <button
                type="button"
                onClick={() => setPreviewId(null)}
                aria-label="Fermer l'aperçu"
                className="rounded-full bg-white/15 p-2 hover:bg-white/25"
              >
                <X size={22} />
              </button>
            </div>

            {/* Grande image */}
            <div className="flex h-[70vh] items-center justify-center">
              <img
                src={previewImage.previewUrl}
                alt={previewImage.file.name}
                draggable={false}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            {/* Navigation */}
            <div className="flex items-center justify-between gap-4 text-white">
              <button
                type="button"
                onClick={() => movePreview(-1)}
                disabled={images.length <= 1}
                className="rounded-lg bg-white/15 px-4 py-2 text-sm hover:bg-white/25 disabled:opacity-30"
              >
                ← Précédente
              </button>

              <p className="min-w-0 truncate text-center text-sm text-slate-300">
                {previewImage.file.name}
              </p>

              <button
                type="button"
                onClick={() => movePreview(1)}
                disabled={images.length <= 1}
                className="rounded-lg bg-white/15 px-4 py-2 text-sm hover:bg-white/25 disabled:opacity-30"
              >
                Suivante →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Messages de réussite ou d'erreur */}
      {message && (
        <p
          role="status"
          className="mt-4 text-sm text-slate-600 dark:text-zinc-300"
        >
          {message}
        </p>
      )}
    </section>
  );
}

export default SendClipboard;
