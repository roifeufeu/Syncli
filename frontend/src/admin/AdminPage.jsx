import { useState } from "react";
import SupabaseSection from "./sections/SupabaseSection";
import {
  ArrowLeft,
  Database,
  Trash2,
  Settings2,
  Construction,
} from "lucide-react";

const sections = [
  {
    id: "supabase",
    label: "Supabase",
    icon: Database,
    title: "Informations Supabase",
    description:
      "Stockage global, utilisation des ressources et statistiques de Syncli.",
  },
  {
    id: "cleanup",
    label: "Nettoyage",
    icon: Trash2,
    title: "Gestion du nettoyage",
    description:
      "Suivi des nettoyages et lancement manuel du nettoyage des éléments expirés.",
  },
];

function AdminPage({ onBack }) {
  const [activeSection, setActiveSection] = useState("supabase");

  const currentSection =
    sections.find((section) => section.id === activeSection) ?? sections[0];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      {/* En-tête de la page */}
      <div className="mb-8">
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
        >
          <ArrowLeft size={17} />
          Retour à Syncli
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Settings2 size={23} />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-50">
              Gestion de Syncli
            </h1>

            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              Administration et suivi de l'application.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-6 md:flex-row">
        {/* Navigation des rubriques */}
        <aside className="w-full shrink-0 md:w-56">
          <nav
            aria-label="Rubriques administrateur"
            className="flex gap-2 rounded-xl border border-slate-200 bg-white p-2 md:flex-col dark:border-zinc-800 dark:bg-zinc-900"
          >
            {sections.map((section) => {
              const Icon = section.icon;
              const selected = activeSection === section.id;

              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  aria-current={selected ? "page" : undefined}
                  className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium transition md:flex-none ${
                    selected
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Contenu de la rubrique */}
        <section className="min-w-0 flex-1">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-zinc-50">
              {currentSection.title}
            </h2>

            <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
              {currentSection.description}
            </p>

            {/* Contenu de la rubrique sélectionnée */}
            {activeSection === "supabase" ? (
              <SupabaseSection />
            ) : (
              <div className="mt-6 flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center dark:border-zinc-700 dark:bg-zinc-800/50">
                <Construction
                  size={30}
                  className="text-slate-400 dark:text-zinc-500"
                />

                <p className="mt-3 font-medium text-slate-700 dark:text-zinc-200">
                  Rubrique en préparation
                </p>

                <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-zinc-400">
                  Les fonctionnalités de cette rubrique seront ajoutées
                  progressivement.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export default AdminPage;
