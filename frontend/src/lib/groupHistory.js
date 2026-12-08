/**
 * Transformer les éléments de l'historique
 * en cartes individuelles ou en groupes.
 */
export function groupHistoryItems(items) {
  const entries = [];
  const groups = new Map();

  for (const item of items) {
    // Les images, documents et vidéos peuvent appartenir à un groupe.
    const isGroupedFile =
      item.group_id && ["image", "file", "video"].includes(item.type);

    if (!isGroupedFile) {
      entries.push({
        kind: "single",
        id: `item-${item.id}`,
        item,
        created_at: item.created_at,
      });

      continue;
    }

    if (!groups.has(item.group_id)) {
      const group = {
        kind: "group",
        id: `group-${item.group_id}`,
        groupId: item.group_id,
        items: [],
      };

      groups.set(item.group_id, group);
      entries.push(group);
    }

    groups.get(item.group_id).items.push(item);
  }

  return entries
    .map((entry) => {
      if (entry.kind === "single") return entry;

      // Respecter l'ordre de sélection lors de l'envoi.
      const groupItems = [...entry.items].sort(
        (a, b) => a.group_position - b.group_position,
      );

      // Un groupe réduit à un fichier devient une carte classique.
      if (groupItems.length === 1) {
        const item = groupItems[0];

        return {
          kind: "single",
          id: `item-${item.id}`,
          item,
          created_at: item.created_at,
        };
      }

      const onlyImages = groupItems.every((item) => item.type === "image");

      return {
        ...entry,
        items: groupItems,
        count: groupItems.length,
        title: `Groupe de ${groupItems.length} ${
          onlyImages ? "images" : "fichiers"
        }`,
        totalSize: groupItems.reduce(
          (sum, item) => sum + Number(item.file_size || 0),
          0,
        ),
        created_at: groupItems[0].created_at,
        expires_at: groupItems[0].expires_at,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
}
