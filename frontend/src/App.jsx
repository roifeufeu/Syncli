import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import SendClipboard from "./components/SendClipboard";
import ClipboardHistory from "./components/ClipboardHistory";
import AuthModal from "./components/AuthModal";
import Header from "./components/Header";
import Footer from "./components/Footer";
import AdminPage from "./admin/AdminPage";
import { LockKeyhole } from "lucide-react";

function App() {
  const draftRef = useRef(null);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [passwordResetOpen, setPasswordResetOpen] = useState(false);

  const [historyVersion, setHistoryVersion] = useState(0);
  const [storageSnapshot, setStorageSnapshot] = useState(null);
  const [logoutError, setLogoutError] = useState("");

  // Résultat de la vérification administrateur par le backend.
  const [adminCheck, setAdminCheck] = useState({
    token: null,
    status: "checking",
  });

  // Page actuellement affichée.
  const [currentPage, setCurrentPage] = useState(() =>
    window.location.pathname === "/admin" ? "admin" : "home",
  );

  // Gérer les boutons Précédent / Suivant du navigateur.
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(window.location.pathname === "/admin" ? "admin" : "home");
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  // Naviguer sans recharger toute l'application.
  const navigateTo = useCallback((page) => {
    const path = page === "admin" ? "/admin" : "/";

    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }

    setCurrentPage(page);
  }, []);

  const openAuth = useCallback(() => {
    setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => {
    setAuthOpen(false);
  }, []);

  // Récupération de la session et écoute des changements.
  useEffect(() => {
    let active = true;
    let authEventReceived = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!active) return;

      authEventReceived = true;
      setSession(newSession);
      setAuthReady(true);

      if (event === "PASSWORD_RECOVERY") {
        // L'utilisateur arrive depuis un lien de récupération.
        // On ouvre la fenêtre pour définir un nouveau mot de passe.
        setPasswordResetOpen(true);
        setAuthOpen(true);
      } else if (event === "SIGNED_IN") {
        // Connexion classique : fermer la fenêtre.
        setAuthOpen(false);
      } else if (event === "SIGNED_OUT") {
        setPasswordResetOpen(false);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || authEventReceived) return;

        if (error) {
          console.error("Erreur de session :", error);
        }

        setSession(data?.session ?? null);
        setAuthReady(true);
      })
      .catch((error) => {
        if (!active || authEventReceived) return;

        console.error("Impossible de récupérer la session :", error);
        setSession(null);
        setAuthReady(true);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Vérifier les droits administrateur auprès du backend.
  useEffect(() => {
    const accessToken = session?.access_token;

    if (!accessToken) return;

    let active = true;

    const checkAdmin = async () => {
      let status = "error";

      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/admin/me`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );

        if (response.status === 401 || response.status === 403) {
          status = "denied";
        } else if (response.ok) {
          const data = await response.json();
          status = data.isAdmin === true ? "allowed" : "denied";
        }
      } catch (error) {
        console.error("Erreur vérification administrateur :", error);
      }

      if (!active) return;

      setAdminCheck({
        token: accessToken,
        status,
      });
    };

    void checkAdmin();

    return () => {
      active = false;
    };
  }, [session?.access_token]);

  useEffect(() => {
    const userId = session?.user?.id;

    if (!userId) return;

    let active = true;

    const loadProfile = async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", userId)
        .maybeSingle();

      if (!active) return;

      if (error) {
        console.error("Erreur récupération du pseudo :", error);
        return;
      }

      setProfile({
        userId,
        username: data?.username ?? null,
      });
    };

    void loadProfile();

    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  const logout = async () => {
    setLogoutError("");

    const { error } = await supabase.auth.signOut({
      scope: "local",
    });

    if (error) {
      setLogoutError(error.message || "Impossible de se déconnecter.");
    }
  };

  const isAuthenticated = Boolean(session);

  const adminStatus = !authReady
    ? "checking"
    : !session
      ? "signed-out"
      : adminCheck.token !== session.access_token
        ? "checking"
        : adminCheck.status;

  const isAdmin = adminStatus === "allowed";

  const storageItems =
    session && storageSnapshot?.userId === session.user.id
      ? storageSnapshot.items
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-50">
      {/* En-tête */}
      <Header
        email={session?.user?.email}
        username={
          session
            ? (profile?.userId === session.user.id ? profile.username : null) ||
              session.user.user_metadata?.full_name ||
              session.user.user_metadata?.name ||
              "Compte"
            : null
        }
        onLogin={openAuth}
        onLogout={logout}
        onAdmin={() => navigateTo("admin")}
        isAdmin={isAdmin}
        storageItems={storageItems}
      />

      {currentPage === "admin" ? (
        isAdmin ? (
          <AdminPage onBack={() => navigateTo("home")} />
        ) : (
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <LockKeyhole
                size={32}
                className="mx-auto text-slate-400 dark:text-zinc-500"
              />

              <h1 className="mt-4 text-xl font-semibold">
                Administration de Syncli
              </h1>

              <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
                {adminStatus === "checking"
                  ? "Vérification des droits administrateur..."
                  : adminStatus === "signed-out"
                    ? "Connecte-toi avec un compte administrateur."
                    : adminStatus === "error"
                      ? "Impossible de vérifier les droits administrateur."
                      : "Accès réservé aux administrateurs."}
              </p>

              <button
                type="button"
                onClick={() => navigateTo("home")}
                className="mt-6 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
              >
                Retour à Syncli
              </button>
            </div>
          </main>
        )
      ) : (
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
          {logoutError && (
            <p
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
            >
              {logoutError}
            </p>
          )}

          {/* Le formulaire reste monté pendant la connexion. */}
          <SendClipboard
            draftRef={draftRef}
            isAuthenticated={isAuthenticated}
            onAuthRequired={openAuth}
            onItemAdded={() => setHistoryVersion((version) => version + 1)}
          />

          <section className="mt-10">
            {!authReady ? (
              /* Vérification de la session au lancement */
              <div className="text-sm text-slate-500 dark:text-zinc-400">
                Vérification de la session...
              </div>
            ) : isAuthenticated ? (
              /* Historique du compte connecté */
              <ClipboardHistory
                key={session.user.id}
                refreshKey={historyVersion}
                onItemsChange={setStorageSnapshot}
                storageUserId={session.user.id}
              />
            ) : (
              /* Historique du visiteur */
              <div>
                <h2 className="mb-5 text-xl font-semibold text-slate-900 dark:text-zinc-50">
                  Vos éléments récents
                </h2>

                <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
                    <LockKeyhole size={24} />
                  </div>

                  <div>
                    <p className="font-medium text-slate-800 dark:text-zinc-100">
                      Vous n'êtes pas connecté
                    </p>

                    <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-zinc-400">
                      Connectez-vous pour retrouver votre historique et accéder
                      à vos éléments sur tous vos appareils.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={openAuth}
                    className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
                  >
                    Se connecter
                  </button>
                </div>
              </div>
            )}
          </section>
        </main>
      )}

      <Footer />

      {/* Fenêtre d'authentification superposée */}

      <AuthModal
        open={authOpen}
        onClose={closeAuth}
        onBeforeGoogleSignIn={() => draftRef.current?.saveGoogleDraft()}
        passwordReset={passwordResetOpen}
        onPasswordResetComplete={() => {
          setPasswordResetOpen(false);
          setAuthOpen(false);
        }}
      />
    </div>
  );
}

export default App;
