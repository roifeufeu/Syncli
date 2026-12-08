const MAX_THUMBNAIL_SIZE = 100 * 1024; // 100 Ko

/**
 * Générer une miniature JPEG depuis un fichier vidéo local.
 *
 * - Capture à 20 % de la durée
 * - Résolution maximale de 320 × 180
 * - Compression automatique
 * - Aucun appel réseau
 */

export async function createVideoThumbnail(file) {
  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement("video");

  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;

  let timeoutId;

  try {
    // Charger la vidéo et atteindre la frame souhaitée.
    const frameReady = new Promise((resolve, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Délai de génération de la miniature dépassé"));
      }, 20000);

      video.addEventListener(
        "loadedmetadata",
        () => {
          if (!Number.isFinite(video.duration) || video.duration <= 0) {
            reject(new Error("Durée de vidéo invalide"));
            return;
          }

          try {
            video.currentTime = video.duration * 0.2;
          } catch {
            reject(new Error("Impossible de parcourir la vidéo"));
          }
        },
        { once: true },
      );

      video.addEventListener("seeked", resolve, { once: true });

      video.addEventListener(
        "error",
        () => reject(new Error("Impossible de lire la vidéo")),
        { once: true },
      );
    });

    video.src = videoUrl;
    video.load();

    await frameReady;

    clearTimeout(timeoutId);

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context || !video.videoWidth || !video.videoHeight) {
      throw new Error("Impossible de capturer la miniature");
    }

    // Adapter la compression si nécessaire.
    for (const width of [320, 240, 160]) {
      const height = Math.round((width * 9) / 16);

      canvas.width = width;
      canvas.height = height;

      // Fond noir pour les vidéos verticales ou très larges.
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);

      // Conserver les proportions de la vidéo.
      const scale = Math.min(
        width / video.videoWidth,
        height / video.videoHeight,
      );

      const imageWidth = video.videoWidth * scale;
      const imageHeight = video.videoHeight * scale;

      const x = (width - imageWidth) / 2;
      const y = (height - imageHeight) / 2;

      context.drawImage(video, x, y, imageWidth, imageHeight);

      for (const quality of [0.75, 0.6, 0.45, 0.3]) {
        const blob = await new Promise((resolve) => {
          canvas.toBlob(resolve, "image/jpeg", quality);
        });

        if (!blob) {
          throw new Error("Impossible de créer le JPEG");
        }

        if (blob.size <= MAX_THUMBNAIL_SIZE) {
          return new File([blob], "thumbnail.jpg", {
            type: "image/jpeg",
          });
        }
      }
    }

    throw new Error("Miniature trop volumineuse");
  } finally {
    clearTimeout(timeoutId);

    // Libérer les ressources locales.
    video.pause();
    video.removeAttribute("src");
    video.load();

    URL.revokeObjectURL(videoUrl);
  }
}
