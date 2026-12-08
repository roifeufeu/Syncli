import { prepareUploadQueue, appendGroupFields } from "./uploadGrouping";
import { createVideoThumbnail } from "./videoThumbnail";

/**
 * Envoyer une sélection contenant des images,
 * des documents, ou les deux.
 *
 * Les fichiers sont envoyés successivement afin
 * de conserver la gestion actuelle du quota.
 */
export async function sendUploadBatch(items, accessToken, apiUrl) {
  const queue = prepareUploadQueue(items);

  const sentIds = new Set();
  const failedNames = [];

  let firstError = "";
  let sessionExpired = false;

  for (const item of queue) {
    // Choisir la route et le champ selon le type de fichier.
    const uploadTarget =
      item.kind === "image"
        ? { fieldName: "image", endpoint: "/items/image" }
        : item.kind === "video"
          ? { fieldName: "video", endpoint: "/items/video" }
          : { fieldName: "file", endpoint: "/items/file" };

    const { fieldName, endpoint } = uploadTarget;

    const formData = new FormData();

    formData.append(fieldName, item.file);

    // Tous les fichiers du même envoi partagent
    // un identifiant de groupe.
    appendGroupFields(formData, item);

    try {
      // Générer la miniature depuis la vidéo locale.
      // Aucun téléchargement depuis Supabase n'est nécessaire.
      if (item.kind === "video") {
        try {
          const thumbnail = await createVideoThumbnail(item.file);

          // Le backend attend le champ "thumbnail".
          formData.append("thumbnail", thumbnail, thumbnail.name);
        } catch (error) {
          // Si la miniature échoue, l'envoi vidéo reste possible.
          console.warn("[Syncli] Impossible de générer la miniature :", error);
        }
      }

      const response = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      });

      // Arrêter l'envoi si la session a expiré.
      if (response.status === 401) {
        sessionExpired = true;
        break;
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        failedNames.push(item.file.name);

        if (!firstError) {
          firstError = data.error || "Erreur lors de l'envoi";
        }

        continue;
      }

      sentIds.add(item.id);
    } catch {
      failedNames.push(item.file.name);

      if (!firstError) {
        firstError = "Impossible de contacter le serveur";
      }
    }
  }

  return {
    queue,
    sentIds,
    failedNames,
    firstError,
    sessionExpired,
  };
}
