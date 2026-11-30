import { prepareUploadQueue, appendGroupFields } from "./uploadGrouping";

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
    const isImage = item.kind === "image";
    const fieldName = isImage ? "image" : "file";
    const endpoint = isImage ? "/items/image" : "/items/file";

    const formData = new FormData();

    formData.append(fieldName, item.file);

    // Tous les fichiers du même envoi partagent
    // un identifiant de groupe.
    appendGroupFields(formData, item);

    try {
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
