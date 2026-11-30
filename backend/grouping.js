const MAX_GROUP_ITEMS = 10;

// Vérifier le format d'un identifiant UUID.
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Préparer les informations d'un fichier appartenant à un groupe.
 *
 * Si aucun groupe n'est fourni, l'envoi reste individuel.
 */
async function prepareGroupData(userSupabase, userId, body = {}) {
  const groupId = body.group_id;
  const rawPosition = body.group_position;

  // Envoi individuel : aucune information de groupe.
  if (groupId == null && rawPosition == null) {
    return { fields: {} };
  }

  // Un groupe doit avoir un identifiant et une position valides.
  const validPosition =
    typeof rawPosition === "string" &&
    /^(0|[1-9]\d*)$/.test(rawPosition) &&
    Number.isSafeInteger(Number(rawPosition)) &&
    Number(rawPosition) < MAX_GROUP_ITEMS;

  if (
    typeof groupId !== "string" ||
    !UUID_REGEX.test(groupId) ||
    !validPosition
  ) {
    return {
      status: 400,
      error: "Informations du groupe invalides.",
    };
  }

  // Chercher le premier fichier du groupe appartenant
  // au compte connecté.
  const { data: firstItem, error } = await userSupabase
    .from("clipboard_items")
    .select("created_at, expires_at")
    .eq("user_id", userId)
    .eq("group_id", groupId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Erreur recherche groupe :", error);

    return {
      status: 500,
      error: "Impossible de vérifier le groupe.",
    };
  }

  // Ne pas ajouter de fichier à un groupe expiré.
  if (
    firstItem &&
    (!firstItem.expires_at ||
      new Date(firstItem.expires_at).getTime() <= Date.now())
  ) {
    return {
      status: 409,
      error: "Ce groupe a expiré.",
    };
  }

  return {
    fields: {
      group_id: groupId,
      group_position: Number(rawPosition),

      // Les fichiers suivants héritent des dates du premier.
      // Le premier utilise les valeurs par défaut de PostgreSQL.
      ...(firstItem
        ? {
            created_at: firstItem.created_at,
            expires_at: firstItem.expires_at,
          }
        : {}),
    },
  };
}

module.exports = { prepareGroupData };
