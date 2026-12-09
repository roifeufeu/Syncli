// Calculer les statistiques globales du stockage.
async function calculateStorageStats(adminSupabase) {
  const PAGE_SIZE = 1000;
  let offset = 0;

  const stats = {
    totalBytes: 0,
    totalFiles: 0,
    images: { count: 0, bytes: 0 },
    documents: { count: 0, bytes: 0 },
    videos: { count: 0, bytes: 0 },
  };

  while (true) {
    const { data: items, error } = await adminSupabase
      .from("clipboard_items")
      .select("id, type, file_size, thumbnail_size")
      .in("type", ["image", "file", "video"])
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    const batch = items ?? [];

    for (const item of batch) {
      const fileBytes = Math.max(0, Number(item.file_size) || 0);
      const thumbnailBytes = Math.max(0, Number(item.thumbnail_size) || 0);

      const bytes = fileBytes + thumbnailBytes;

      const category =
        item.type === "image"
          ? stats.images
          : item.type === "video"
            ? stats.videos
            : stats.documents;

      category.count += 1;
      category.bytes += bytes;

      stats.totalFiles += 1;
      stats.totalBytes += bytes;
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }

    offset += PAGE_SIZE;
  }

  return stats;
}

// Calculer et enregistrer un nouveau relevé.
async function saveStorageStats(adminSupabase) {
  const stats = await calculateStorageStats(adminSupabase);

  const { error } = await adminSupabase.from("storage_stats").insert({
    total_bytes: stats.totalBytes,
    total_files: stats.totalFiles,

    images_count: stats.images.count,
    images_bytes: stats.images.bytes,

    documents_count: stats.documents.count,
    documents_bytes: stats.documents.bytes,

    videos_count: stats.videos.count,
    videos_bytes: stats.videos.bytes,
  });

  if (error) {
    throw error;
  }

  return stats;
}

// Récupérer le dernier relevé enregistré.
async function getLatestStorageStats(adminSupabase) {
  const { data, error } = await adminSupabase
    .from("storage_stats")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return {
    updatedAt: data.created_at,
    totalBytes: data.total_bytes,
    totalFiles: data.total_files,

    images: {
      count: data.images_count,
      bytes: data.images_bytes,
    },

    documents: {
      count: data.documents_count,
      bytes: data.documents_bytes,
    },

    videos: {
      count: data.videos_count,
      bytes: data.videos_bytes,
    },
  };
}

module.exports = {
  calculateStorageStats,
  saveStorageStats,
  getLatestStorageStats,
};
