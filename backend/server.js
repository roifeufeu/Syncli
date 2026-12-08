require("dotenv").config();

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const crypto = require("crypto");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const { getStorageUsage, requireStorageQuota } = require("./storageQuota");
const { prepareGroupData } = require("./grouping");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_PUBLISHABLE_KEY,
);

const adminSupabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  },
);

const app = express();
const PORT = process.env.PORT || 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",

  limits: {
    fileSize: 10 * 1024 * 1024, // 10 Mo maximum
  },

  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Le fichier doit être une image"));
    }

    cb(null, true);
  },
});

const MAX_FILE_SIZE = 20 * 1000 * 1000; // 20 Mo

const allowedFileFormats = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".zip": "application/zip",
};

const uploadFile = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",

  limits: {
    fileSize: MAX_FILE_SIZE,
  },

  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    if (!Object.hasOwn(allowedFileFormats, extension)) {
      return cb(new Error("Format de fichier non autorisé"));
    }

    cb(null, true);
  },
}).single("file");

const MAX_VIDEO_SIZE = 50 * 1000 * 1000; // 50 Mo
const MAX_THUMBNAIL_SIZE = 100 * 1024; // 100 Ko

const uploadVideo = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",

  limits: {
    fileSize: MAX_VIDEO_SIZE,
    files: 2,
  },

  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    // Vidéo principale.
    if (file.fieldname === "video") {
      if (extension !== ".mp4" || file.mimetype !== "video/mp4") {
        return cb(new Error("Format vidéo non autorisé (MP4 uniquement)"));
      }

      return cb(null, true);
    }

    // Miniature JPEG.
    if (file.fieldname === "thumbnail") {
      if (
        ![".jpg", ".jpeg"].includes(extension) ||
        file.mimetype !== "image/jpeg"
      ) {
        return cb(new Error("Miniature invalide (JPEG uniquement)"));
      }

      return cb(null, true);
    }

    return cb(new Error("Champ de fichier non autorisé"));
  },
}).fields([
  { name: "video", maxCount: 1 },
  { name: "thumbnail", maxCount: 1 },
]);

// Vérification élémentaire de la signature du fichier.
// Elle ne remplace pas une analyse complète du contenu.
function isValidFileSignature(buffer, extension) {
  if (!buffer || buffer.length === 0) return false;

  const zipSignature =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06));

  const officeOpenXml = [".docx", ".xlsx", ".pptx"];

  if (extension === ".zip" || officeOpenXml.includes(extension)) {
    return zipSignature;
  }

  if (extension === ".pdf") {
    return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }

  if ([".doc", ".xls", ".ppt"].includes(extension)) {
    const oleSignature = Buffer.from("d0cf11e0a1b11ae1", "hex");

    return buffer.length >= 8 && buffer.subarray(0, 8).equals(oleSignature);
  }

  if ([".txt", ".csv"].includes(extension)) {
    return !buffer.subarray(0, 4096).includes(0);
  }

  return false;
}

const allowedOrigins = (process.env.FRONTEND_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
  }),
);

app.use(express.json());

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({
        success: false,
        error: "Utilisateur non authentifié",
      });
    }

    req.user = user;
    req.accessToken = token;

    next();
  } catch (error) {
    next(error);
  }
}

// Vérifier que l'utilisateur authentifié est administrateur.
function requireAdmin(req, res, next) {
  if (req.user?.app_metadata?.syncli_role !== "admin") {
    return res.status(403).json({
      success: false,
      error: "Accès réservé à l'administrateur",
    });
  }

  next();
}

// Vérifier les droits du compte administrateur.
app.get("/admin/me", requireAuth, requireAdmin, (req, res) => {
  return res.json({
    success: true,
    isAdmin: true,
  });
});

/*
 * Statistiques globales du stockage Syncli.
 * Accès réservé aux administrateurs.
 */
app.get(
  "/admin/supabase/usage",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const PAGE_SIZE = 1000;
      let offset = 0;

      const stats = {
        totalBytes: 0,
        totalFiles: 0,
        images: {
          count: 0,
          bytes: 0,
        },
        documents: {
          count: 0,
          bytes: 0,
        },
        videos: {
          count: 0,
          bytes: 0,
        },
      };

      // Lire les fichiers par lots pour éviter la limite
      // de résultats par requête de Supabase.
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

          // Ajouter la taille de la miniature éventuelle.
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

          // Une vidéo et sa miniature représentent un élément.
          stats.totalFiles += 1;
          stats.totalBytes += bytes;
        }

        if (batch.length < PAGE_SIZE) {
          break;
        }

        offset += PAGE_SIZE;
      }

      return res.json({
        success: true,
        ...stats,
      });
    } catch (error) {
      console.error("Erreur statistiques globales Supabase :", error);

      return res.status(500).json({
        success: false,
        error: "Impossible de récupérer les statistiques globales.",
      });
    }
  },
);

app.get("/storage/usage", requireAuth, async (req, res) => {
  try {
    const usage = await getStorageUsage(req.accessToken);

    return res.json({
      success: true,
      ...usage,
    });
  } catch (error) {
    console.error("Erreur récupération stockage :", error);

    return res.status(500).json({
      success: false,
      error: "Impossible de récupérer le stockage utilisé",
    });
  }
});

app.get("/", (req, res) => {
  res.json({ message: "Backend OK" });
});

/*
 * Connexion avec un pseudo OU une adresse e-mail.
 * Le mot de passe est toujours vérifié par Supabase Auth.
 */
app.post("/auth/login", async (req, res) => {
  const { identifier, password } = req.body || {};

  const invalidCredentials = () =>
    res.status(401).json({
      success: false,
      error: "Identifiant ou mot de passe incorrect.",
    });

  if (
    typeof identifier !== "string" ||
    typeof password !== "string" ||
    !identifier.trim() ||
    !password
  ) {
    return invalidCredentials();
  }

  const cleanIdentifier = identifier.trim();

  try {
    let email = cleanIdentifier;

    // Si l'identifiant ne contient pas @, c'est un pseudo.
    if (!cleanIdentifier.includes("@")) {
      if (!/^[A-Za-z0-9_]{3,30}$/.test(cleanIdentifier)) {
        return invalidCredentials();
      }

      // Retrouver l'ID associé au pseudo.
      const { data: userId, error: lookupError } = await adminSupabase.rpc(
        "get_profile_id_for_login",
        {
          candidate_username: cleanIdentifier,
        },
      );

      if (lookupError) {
        console.error("Erreur recherche pseudo :", lookupError);

        return res.status(500).json({
          success: false,
          error: "Connexion momentanément indisponible.",
        });
      }

      if (!userId) {
        return invalidCredentials();
      }

      // Retrouver l'e-mail, uniquement côté backend.
      const { data: userData, error: userError } =
        await adminSupabase.auth.admin.getUserById(userId);

      if (userError || !userData?.user?.email) {
        console.error("Erreur récupération compte :", userError);

        return res.status(500).json({
          success: false,
          error: "Connexion momentanément indisponible.",
        });
      }

      email = userData.user.email;
    }

    // Client isolé pour chaque tentative de connexion.
    // On ne connecte jamais l'utilisateur au client administrateur.
    const loginSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );

    const { data, error } = await loginSupabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      if (error.status === 429) {
        return res.status(429).json({
          success: false,
          error: "Trop de tentatives. Réessaie plus tard.",
        });
      }

      return invalidCredentials();
    }

    if (!data?.session?.access_token || !data.session.refresh_token) {
      return invalidCredentials();
    }

    // Les jetons permettront au frontend d'ouvrir
    // la session avec son propre client Supabase.
    return res.json({
      success: true,
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (error) {
    console.error("Erreur connexion :", error);

    return res.status(500).json({
      success: false,
      error: "Connexion momentanément indisponible.",
    });
  }
});

app.post("/items/text", async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.split(" ")[1];

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return res.status(401).json({
      success: false,
      error: "Utilisateur non authentifié",
    });
  }

  const { text } = req.body;

  if (!text || !text.trim()) {
    return res.status(400).json({
      success: false,
      error: "Le texte est vide",
    });
  }

  const userSupabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data, error } = await userSupabase
    .from("clipboard_items")
    .insert({
      user_id: user.id,
      type: "text",
      text_content: text,
    })
    .select()
    .single();

  if (error) {
    console.error("Erreur enregistrement texte :", error);

    return res.status(500).json({
      success: false,
      error: "Impossible d'enregistrer le texte. Réessaie.",
    });
  }

  res.status(201).json({
    success: true,
    message: "Texte enregistré",
    item: data,
  });
});

app.patch("/items/:id", requireAuth, async (req, res) => {
  try {
    const { text } = req.body;

    // Vérifier le nouveau contenu
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: "Le texte ne peut pas être vide",
      });
    }

    // Client Supabase authentifié avec le compte connecté
    const userSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_PUBLISHABLE_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${req.accessToken}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );

    // Modifier uniquement le texte de l'utilisateur
    const { data, error } = await userSupabase
      .from("clipboard_items")
      .update({
        text_content: text,
      })
      .eq("id", req.params.id)
      .eq("user_id", req.user.id)
      .eq("type", "text")
      .gt("expires_at", new Date().toISOString())
      .select()
      .maybeSingle();

    if (error) {
      console.error("Erreur modification texte :", error);

      return res.status(500).json({
        success: false,
        error: "Impossible de modifier le texte",
      });
    }

    if (!data) {
      return res.status(404).json({
        success: false,
        error: "Texte introuvable, expiré ou non autorisé",
      });
    }

    return res.json({
      success: true,
      message: "Texte modifié",
      item: data,
    });
  } catch (error) {
    console.error("Erreur PATCH texte :", error);

    return res.status(500).json({
      success: false,
      error: "Une erreur est survenue lors de la modification",
    });
  }
});

app.post(
  "/items/image",
  requireAuth,
  upload.single("image"),
  requireStorageQuota,
  async (req, res) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        error: "Token manquant",
      });
    }

    const token = authHeader.split(" ")[1];

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(token);

    if (userError || !user) {
      return res.status(401).json({
        success: false,
        error: "Utilisateur non authentifié",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "Aucune image envoyée",
      });
    }

    let detectedType;

    try {
      const { fileTypeFromBuffer } = await import("file-type");
      detectedType = await fileTypeFromBuffer(req.file.buffer);
    } catch (error) {
      console.error("Erreur de vérification du fichier :", error);

      return res.status(500).json({
        success: false,
        error: "Impossible de vérifier le fichier",
      });
    }

    const allowedImageTypes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ]);

    if (!detectedType || !allowedImageTypes.has(detectedType.mime)) {
      return res.status(400).json({
        success: false,
        error: "Format non autorisé (JPG, PNG, WebP ou GIF)",
      });
    }

    const userSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_PUBLISHABLE_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );

    // Préparer les informations du groupe si l'image fait partie d'un envoi multiple.
    const groupResult = await prepareGroupData(userSupabase, user.id, req.body);

    if (groupResult.error) {
      return res.status(groupResult.status).json({
        success: false,
        error: groupResult.error,
      });
    }

    const fileName = `${crypto.randomUUID()}.${detectedType.ext}`;
    const storagePath = `${user.id}/${fileName}`;

    const { error: uploadError } = await userSupabase.storage
      .from("clipboard-images")
      .upload(storagePath, req.file.buffer, {
        contentType: detectedType.mime,
        upsert: false,
      });

    if (uploadError) {
      console.error("Erreur upload image :", uploadError);

      return res.status(500).json({
        success: false,
        error: "Impossible d'envoyer l'image. Réessaie.",
      });
    }

    const { data, error: databaseError } = await userSupabase
      .from("clipboard_items")
      .insert({
        user_id: user.id,
        type: "image",
        storage_path: storagePath,
        original_filename: req.file.originalname,
        mime_type: detectedType.mime,
        file_size: req.file.size,
        ...groupResult.fields,
      })
      .select()
      .single();

    if (databaseError) {
      console.error("Erreur enregistrement image :", databaseError);

      // Supprimer l'image envoyée si l'enregistrement BDD échoue
      const { error: cleanupError } = await userSupabase.storage
        .from("clipboard-images")
        .remove([storagePath]);

      if (cleanupError) {
        console.error("Erreur nettoyage image :", cleanupError);
      }

      if (databaseError.message?.includes("STORAGE_QUOTA_EXCEEDED")) {
        return res.status(409).json({
          success: false,
          error: "Quota de stockage de 100 Mo atteint.",
        });
      }

      return res.status(500).json({
        success: false,
        error: "Impossible d'enregistrer l'image. Réessaie.",
      });
    }

    res.status(201).json({
      success: true,
      message: "Image enregistrée",
      item: data,
    });
  },
);

app.post(
  "/items/file",
  requireAuth,

  // Gestion des erreurs spécifiques aux documents
  (req, res, next) => {
    uploadFile(req, res, (error) => {
      if (!error) return next();

      if (
        error instanceof multer.MulterError &&
        error.code === "LIMIT_FILE_SIZE"
      ) {
        return res.status(413).json({
          success: false,
          error: "Fichier trop volumineux (20 Mo maximum)",
        });
      }

      return res.status(400).json({
        success: false,
        error: error.message || "Fichier invalide",
      });
    });
  },

  requireStorageQuota,

  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "Aucun fichier envoyé",
      });
    }

    const extension = path.extname(req.file.originalname).toLowerCase();

    const mimeType = allowedFileFormats[extension];

    if (!mimeType || !isValidFileSignature(req.file.buffer, extension)) {
      return res.status(400).json({
        success: false,
        error: "Le fichier ne correspond pas à un format autorisé",
      });
    }

    const userSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_PUBLISHABLE_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${req.accessToken}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );

    // Préparer les informations du groupe si le fichier
    // appartient à un envoi multiple.
    const groupResult = await prepareGroupData(
      userSupabase,
      req.user.id,
      req.body,
    );

    if (groupResult.error) {
      return res.status(groupResult.status).json({
        success: false,
        error: groupResult.error,
      });
    }

    const fileName = `${crypto.randomUUID()}${extension}`;
    const storagePath = `${req.user.id}/${fileName}`;

    // 1. Enregistrer le fichier dans Storage
    const { error: uploadError } = await userSupabase.storage
      .from("clipboard-files")
      .upload(storagePath, req.file.buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Erreur upload fichier :", uploadError);

      return res.status(500).json({
        success: false,
        error: "Impossible d'envoyer le fichier",
      });
    }

    // 2. Enregistrer les métadonnées dans PostgreSQL
    const { data, error: databaseError } = await userSupabase
      .from("clipboard_items")
      .insert({
        user_id: req.user.id,
        type: "file",
        storage_path: storagePath,
        original_filename: req.file.originalname,
        mime_type: mimeType,
        file_size: req.file.size,
        ...groupResult.fields,
      })
      .select()
      .single();

    if (databaseError) {
      console.error("Erreur BDD fichier :", databaseError);

      // Nettoyer le fichier si l'insertion échoue
      const { error: cleanupError } = await userSupabase.storage
        .from("clipboard-files")
        .remove([storagePath]);

      if (cleanupError) {
        console.error("Erreur nettoyage fichier :", cleanupError);
      }

      if (databaseError.message?.includes("STORAGE_QUOTA_EXCEEDED")) {
        return res.status(409).json({
          success: false,
          error: "Quota de stockage de 100 Mo atteint.",
        });
      }

      return res.status(500).json({
        success: false,
        error: "Impossible d'enregistrer le fichier",
      });
    }

    // 3. Confirmation
    return res.status(201).json({
      success: true,
      message: "Fichier enregistré",
      item: data,
    });
  },
);

/*
 * Envoi d'une vidéo MP4.
 * Limite : 50 Mo par vidéo.
 */
app.post(
  "/items/video",
  requireAuth,

  // Réception et validation initiale du fichier
  (req, res, next) => {
    uploadVideo(req, res, (error) => {
      if (!error) {
        // Conserver req.file pour le middleware de quota existant.
        req.file = req.files?.video?.[0] ?? null;

        // Miniature facultative pour conserver la compatibilité.
        req.thumbnailFile = req.files?.thumbnail?.[0] ?? null;

        // Limiter la miniature à 100 Ko.
        if (req.thumbnailFile && req.thumbnailFile.size > MAX_THUMBNAIL_SIZE) {
          return res.status(413).json({
            success: false,
            error: "Miniature trop volumineuse (100 Ko maximum)",
          });
        }

        return next();
      }

      if (
        error instanceof multer.MulterError &&
        error.code === "LIMIT_FILE_SIZE"
      ) {
        return res.status(413).json({
          success: false,
          error: "Vidéo trop volumineuse (50 Mo maximum)",
        });
      }

      return res.status(400).json({
        success: false,
        error: error.message || "Vidéo invalide",
      });
    });
  },

  requireStorageQuota,

  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: "Aucune vidéo envoyée",
        });
      }

      // Vérifier le contenu réel de la vidéo.
      let detectedType;

      try {
        const { fileTypeFromBuffer } = await import("file-type");
        detectedType = await fileTypeFromBuffer(req.file.buffer);
      } catch (error) {
        console.error("Erreur vérification vidéo :", error);

        return res.status(500).json({
          success: false,
          error: "Impossible de vérifier la vidéo",
        });
      }

      if (!detectedType || detectedType.mime !== "video/mp4") {
        return res.status(400).json({
          success: false,
          error: "Le fichier ne correspond pas à une vidéo MP4",
        });
      }

      // Vérifier que la miniature est réellement un JPEG.
      if (req.thumbnailFile) {
        if (req.thumbnailFile.size === 0) {
          return res.status(400).json({
            success: false,
            error: "La miniature est vide",
          });
        }

        const { fileTypeFromBuffer } = await import("file-type");
        const thumbnailType = await fileTypeFromBuffer(
          req.thumbnailFile.buffer,
        );

        if (!thumbnailType || thumbnailType.mime !== "image/jpeg") {
          return res.status(400).json({
            success: false,
            error: "La miniature doit être une image JPEG valide",
          });
        }
      }

      // Client Supabase lié au compte connecté.
      const userSupabase = createClient(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_PUBLISHABLE_KEY,
        {
          global: {
            headers: {
              Authorization: `Bearer ${req.accessToken}`,
            },
          },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );

      // Préparer le groupe si la vidéo fait partie
      // d'un envoi multiple.
      const groupResult = await prepareGroupData(
        userSupabase,
        req.user.id,
        req.body,
      );

      if (groupResult.error) {
        return res.status(groupResult.status).json({
          success: false,
          error: groupResult.error,
        });
      }

      // Générer un nom unique pour la vidéo.
      const fileName = `${crypto.randomUUID()}.mp4`;
      const storagePath = `${req.user.id}/${fileName}`;

      // La miniature est stockée dans le bucket d'images existant.
      const thumbnailPath = req.thumbnailFile
        ? `${req.user.id}/video-thumbnails/${crypto.randomUUID()}.jpg`
        : null;

      // Enregistrer la vidéo dans Supabase Storage.
      const { error: uploadError } = await userSupabase.storage
        .from("clipboard-videos")
        .upload(storagePath, req.file.buffer, {
          contentType: "video/mp4",
          upsert: false,
        });

      if (uploadError) {
        console.error("Erreur upload vidéo :", uploadError);

        return res.status(500).json({
          success: false,
          error: "Impossible d'envoyer la vidéo",
        });
      }

      // Enregistrer la miniature si elle est fournie.
      if (req.thumbnailFile) {
        const { error: thumbnailUploadError } = await userSupabase.storage
          .from("clipboard-images")
          .upload(thumbnailPath, req.thumbnailFile.buffer, {
            contentType: "image/jpeg",
            upsert: false,
          });

        if (thumbnailUploadError) {
          console.error("Erreur upload miniature :", thumbnailUploadError);

          // La vidéo a déjà été envoyée : la retirer.
          const { error: rollbackError } = await userSupabase.storage
            .from("clipboard-videos")
            .remove([storagePath]);

          if (rollbackError) {
            console.error("Erreur annulation upload vidéo :", rollbackError);
          }

          return res.status(500).json({
            success: false,
            error: "Impossible d'enregistrer la miniature",
          });
        }
      }

      // Enregistrer les métadonnées dans PostgreSQL.

      const { data, error: databaseError } = await userSupabase
        .from("clipboard_items")
        .insert({
          user_id: req.user.id,
          type: "video",
          storage_path: storagePath,
          original_filename: req.file.originalname,
          mime_type: "video/mp4",
          file_size: req.file.size,
          thumbnail_path: thumbnailPath,
          thumbnail_size: req.thumbnailFile?.size ?? null,
          ...groupResult.fields,
        })

        .select()
        .single();

      if (databaseError) {
        console.error("Erreur BDD vidéo :", databaseError);

        // Supprimer la vidéo si l'insertion en BDD échoue.
        const { error: cleanupError } = await userSupabase.storage
          .from("clipboard-videos")
          .remove([storagePath]);

        if (cleanupError) {
          console.error("Erreur nettoyage vidéo :", cleanupError);
        }

        // Supprimer également sa miniature.
        if (thumbnailPath) {
          const { error: thumbnailCleanupError } = await userSupabase.storage
            .from("clipboard-images")
            .remove([thumbnailPath]);

          if (thumbnailCleanupError) {
            console.error(
              "Erreur nettoyage miniature :",
              thumbnailCleanupError,
            );
          }
        }

        if (databaseError.message?.includes("STORAGE_QUOTA_EXCEEDED")) {
          return res.status(409).json({
            success: false,
            error: "Quota de stockage de 100 Mo atteint.",
          });
        }

        return res.status(500).json({
          success: false,
          error: "Impossible d'enregistrer la vidéo",
        });
      }

      return res.status(201).json({
        success: true,
        message: "Vidéo enregistrée",
        item: data,
      });
    } catch (error) {
      console.error("Erreur envoi vidéo :", error);

      return res.status(500).json({
        success: false,
        error: "Une erreur est survenue pendant l'envoi",
      });
    }
  },
);

app.get("/items", async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.split(" ")[1];

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return res.status(401).json({
      success: false,
      error: "Utilisateur non authentifié",
    });
  }

  const userSupabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data, error } = await userSupabase
    .from("clipboard_items")
    .select("*")
    .eq("type", "text")
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }

  res.json({
    success: true,
    items: data,
  });
});

app.get("/items/images", async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.split(" ")[1];

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return res.status(401).json({
      success: false,
      error: "Utilisateur non authentifié",
    });
  }

  const userSupabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data: items, error } = await userSupabase
    .from("clipboard_items")
    .select("*")
    .eq("type", "image")
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }

  const images = await Promise.all(
    items.map(async (item) => {
      const { data, error: signedUrlError } = await userSupabase.storage
        .from("clipboard-images")
        .createSignedUrl(item.storage_path, 3600);

      if (signedUrlError) {
        return {
          ...item,
          image_url: null,
        };
      }

      return {
        ...item,
        image_url: data.signedUrl,
      };
    }),
  );

  res.json({
    success: true,
    items: images,
  });
});

app.get("/items/history", async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.split(" ")[1];

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return res.status(401).json({
      success: false,
      error: "Utilisateur non authentifié",
    });
  }

  const userSupabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data: items, error } = await userSupabase
    .from("clipboard_items")
    .select("*")
    .eq("user_id", user.id)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Erreur récupération historique :", error);

    return res.status(500).json({
      success: false,
      error: "Impossible de charger l'historique. Réessaie.",
    });
  }

  const history = await Promise.all(
    items.map(async (item) => {
      // Les textes n'ont pas de fichier à télécharger.
      if (!item.storage_path) {
        return item;
      }

      // Choisir le bucket selon le type.
      const bucket =
        item.type === "image"
          ? "clipboard-images"
          : item.type === "file"
            ? "clipboard-files"
            : item.type === "video"
              ? "clipboard-videos"
              : null;

      if (!bucket) {
        return item;
      }

      // Générer un lien temporaire valable une heure.
      const { data, error: signedUrlError } = await userSupabase.storage
        .from(bucket)
        .createSignedUrl(item.storage_path, 3600);

      if (signedUrlError) {
        console.error("Erreur génération URL :", signedUrlError);

        return {
          ...item,
          image_url: null,
          file_url: null,
          video_url: null,
        };
      }

      // Générer une URL temporaire pour la miniature vidéo.
      let thumbnailUrl = null;

      if (item.type === "video" && item.thumbnail_path) {
        const { data: thumbnailData, error: thumbnailError } =
          await userSupabase.storage
            .from("clipboard-images")
            .createSignedUrl(item.thumbnail_path, 3600);

        if (thumbnailError) {
          console.error("Erreur génération URL miniature :", thumbnailError);
        } else {
          thumbnailUrl = thumbnailData.signedUrl;
        }
      }

      // Retourner les URLs adaptées au type de fichier.
      return {
        ...item,
        ...(item.type === "image"
          ? { image_url: data.signedUrl }
          : item.type === "video"
            ? {
                video_url: data.signedUrl,
                thumbnail_url: thumbnailUrl,
              }
            : { file_url: data.signedUrl }),
      };
    }),
  );

  res.json({
    success: true,
    items: history,
  });
});

app.delete("/items/:id", async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      error: "Token manquant",
    });
  }

  const token = authHeader.split(" ")[1];

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return res.status(401).json({
      success: false,
      error: "Utilisateur non authentifié",
    });
  }

  const userSupabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  // On récupère d'abord l'élément
  const { data: item, error: itemError } = await userSupabase
    .from("clipboard_items")
    .select("id, type, storage_path, thumbnail_path")
    .eq("id", req.params.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (itemError) {
    return res.status(500).json({
      success: false,
      error: itemError.message,
    });
  }

  if (!item) {
    return res.status(404).json({
      success: false,
      error: "Élément introuvable",
    });
  }

  // Déterminer le bucket selon le type d'élément
  const storageBucket =
    item.type === "image"
      ? "clipboard-images"
      : item.type === "file"
        ? "clipboard-files"
        : item.type === "video"
          ? "clipboard-videos"
          : null;

  // Supprimer le fichier réel avant son entrée en BDD
  if (storageBucket && item.storage_path) {
    const { error: storageError } = await userSupabase.storage
      .from(storageBucket)
      .remove([item.storage_path]);

    if (storageError) {
      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer le fichier du stockage",
      });
    }
  }

  // Supprimer également la miniature associée à la vidéo.
  if (item.type === "video" && item.thumbnail_path) {
    const { error: thumbnailError } = await userSupabase.storage
      .from("clipboard-images")
      .remove([item.thumbnail_path]);

    if (thumbnailError) {
      console.error("Erreur suppression miniature :", thumbnailError);

      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer la miniature de la vidéo",
      });
    }
  }

  // Puis on supprime l'entrée BDD
  const { error: deleteError } = await userSupabase
    .from("clipboard_items")
    .delete()
    .eq("id", item.id)
    .eq("user_id", user.id);

  if (deleteError) {
    return res.status(500).json({
      success: false,
      error: deleteError.message,
    });
  }

  res.json({
    success: true,
    message: "Élément supprimé",
  });
});

app.post("/maintenance/cleanup-expired", async (req, res) => {
  const cleanupSecret = req.headers["x-cleanup-secret"];

  if (!cleanupSecret || cleanupSecret !== process.env.CLEANUP_SECRET) {
    return res.status(401).json({
      success: false,
      error: "Non autorisé",
    });
  }

  const now = new Date().toISOString();

  // 1. Récupérer tous les éléments expirés
  const { data: expiredItems, error: selectError } = await adminSupabase
    .from("clipboard_items")
    .select("id, type, storage_path, thumbnail_path")
    .lte("expires_at", now);

  if (selectError) {
    return res.status(500).json({
      success: false,
      error: selectError.message,
    });
  }

  if (!expiredItems || expiredItems.length === 0) {
    return res.json({
      success: true,
      deleted: 0,
      message: "Aucun élément expiré",
    });
  }

  // 2. Récupérer les fichiers images à supprimer
  const imagePaths = expiredItems
    .filter((item) => item.type === "image" && item.storage_path)
    .map((item) => item.storage_path);

  // 3. Supprimer les fichiers réels dans Storage
  if (imagePaths.length > 0) {
    const { error: storageError } = await adminSupabase.storage
      .from("clipboard-images")
      .remove(imagePaths);

    if (storageError) {
      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer les images expirées",
      });
    }
  }

  // 4. Supprimer les lignes de la BDD
  const expiredIds = expiredItems.map((item) => item.id);

  // Récupérer les documents expirés
  const filePaths = expiredItems
    .filter((item) => item.type === "file" && item.storage_path)
    .map((item) => item.storage_path);

  // Supprimer les documents de Supabase Storage
  if (filePaths.length > 0) {
    const { error: fileStorageError } = await adminSupabase.storage
      .from("clipboard-files")
      .remove(filePaths);

    if (fileStorageError) {
      console.error("Erreur suppression documents expirés :", fileStorageError);

      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer les documents expirés",
      });
    }
  }

  // Récupérer les vidéos expirées.
  const videoPaths = expiredItems
    .filter((item) => item.type === "video" && item.storage_path)
    .map((item) => item.storage_path);

  // Supprimer les vidéos de Supabase Storage.
  if (videoPaths.length > 0) {
    const { error: videoStorageError } = await adminSupabase.storage
      .from("clipboard-videos")
      .remove(videoPaths);

    if (videoStorageError) {
      console.error("Erreur suppression vidéos expirées :", videoStorageError);

      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer les vidéos expirées",
      });
    }
  }

  // Récupérer les miniatures des vidéos expirées.
  const thumbnailPaths = expiredItems
    .filter((item) => item.type === "video" && item.thumbnail_path)
    .map((item) => item.thumbnail_path);

  // Supprimer les miniatures du bucket d'images.
  if (thumbnailPaths.length > 0) {
    const { error: thumbnailStorageError } = await adminSupabase.storage
      .from("clipboard-images")
      .remove(thumbnailPaths);

    if (thumbnailStorageError) {
      console.error(
        "Erreur suppression miniatures expirées :",
        thumbnailStorageError,
      );

      return res.status(500).json({
        success: false,
        error: "Impossible de supprimer les miniatures expirées",
      });
    }
  }

  const { error: deleteError } = await adminSupabase
    .from("clipboard_items")
    .delete()
    .in("id", expiredIds);

  if (deleteError) {
    return res.status(500).json({
      success: false,
      error: deleteError.message,
    });
  }

  res.json({
    success: true,
    deleted: expiredItems.length,
    deletedImages: imagePaths.length,
    deletedFiles: filePaths.length,
    deletedVideos: videoPaths.length,
    deletedThumbnails: thumbnailPaths.length,
    message: "Nettoyage terminé",
  });
});

app.use((err, req, res, next) => {
  console.error("Erreur serveur :", err);

  // Erreurs liées à Multer

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        success: false,
        error: "Image trop volumineuse (maximum 10 Mo)",
      });
    }

    return res.status(400).json({
      success: false,
      error: "Erreur lors de l'envoi du fichier",
    });
  }

  // Fichier non autorisé
  if (err.message === "Le fichier doit être une image") {
    return res.status(400).json({
      success: false,
      error: "Le fichier doit être une image",
    });
  }

  // JSON invalide
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      error: "Les données envoyées sont invalides",
    });
  }

  // Autres erreurs inattendues
  return res.status(500).json({
    success: false,
    error: "Une erreur interne est survenue",
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
