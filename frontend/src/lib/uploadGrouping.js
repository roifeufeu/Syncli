/**
 * Préparer les fichiers d'un envoi.
 * Les fichiers déjà associés à un groupe conservent
 * leurs informations en cas de nouvelle tentative.
 */
export function prepareUploadQueue(items) {
  const newItems = items.filter((item) => !item.groupId);

  const newGroupId = newItems.length > 1 ? crypto.randomUUID() : null;

  let position = 0;

  return items.map((item) => {
    if (item.groupId || !newGroupId) {
      return item;
    }

    return {
      ...item,
      groupId: newGroupId,
      groupPosition: position++,
    };
  });
}

/**
 * Ajouter les informations du groupe à la requête.
 */
export function appendGroupFields(formData, item) {
  if (!item.groupId) return;

  formData.append("group_id", item.groupId);
  formData.append("group_position", String(item.groupPosition));
}
