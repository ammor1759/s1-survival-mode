import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { openDB } from "idb";

const MODULES = [
  "Gestion",
  "Comptabilité Générale",
  "Macroéconomie",
  "Microéconomie",
  "Droit",
  "Mathématiques",
];
const DB_NAME = "s1-survival-mode-db";
const PDF_DB_NAME = "s1-survival-mode-pdfs";
const EMPTY_MEDIA = { summaries: [], links: [], assets: [] };
const BLOCKS_BY_MODULE = {
  "Gestion": [
    { id: "gestion-b1", label: "Les fonctions de l’organisation", pages: [1], rawText: "La gestion consiste à planifier les objectifs, organiser les ressources, diriger les équipes et contrôler les résultats. Ces fonctions aident l’organisation à atteindre ses objectifs.", keywords: ["planifier", "organiser", "diriger", "contrôler"], concept: "Les fonctions de gestion coordonnent les ressources pour atteindre les objectifs." },
    { id: "gestion-b2", label: "Coûts et seuil de rentabilité", pages: [2], rawText: "Les coûts fixes ne varient pas directement avec le volume d’activité à court terme. Le seuil de rentabilité est le niveau de chiffre d’affaires où le résultat est nul; au-delà, l’activité devient bénéficiaire.", keywords: ["coûts fixes", "volume", "seuil de rentabilité", "résultat"], concept: "Le seuil de rentabilité correspond au point où le résultat est nul." },
    { id: "gestion-b3", label: "Marge et résultat", pages: [3], rawText: "La marge sur coûts variables correspond au chiffre d’affaires diminué des coûts variables. Elle contribue d’abord à couvrir les coûts fixes; le solde après couverture de ces coûts constitue le résultat.", keywords: ["marge", "chiffre d’affaires", "coûts variables", "coûts fixes"], concept: "La marge sur coûts variables contribue à couvrir les coûts fixes." },
  ],
  "Comptabilité Générale": [
    { id: "compta-b1", label: "Le bilan comptable", pages: [1], rawText: "Le bilan présente le patrimoine de l’entreprise à une date donnée. L’actif décrit les biens et droits; le passif décrit les ressources qui financent cet actif. Le total de l’actif est égal au total du passif.", keywords: ["bilan", "actif", "passif", "patrimoine"], concept: "Le bilan décrit le patrimoine et respecte l’égalité actif = passif." },
    { id: "compta-b2", label: "Le compte de résultat", pages: [2], rawText: "Le compte de résultat récapitule les charges et les produits d’une période. La différence entre produits et charges détermine le résultat: bénéfice si les produits sont supérieurs aux charges, perte dans le cas inverse.", keywords: ["charges", "produits", "résultat", "bénéfice"], concept: "La différence entre les produits et les charges forme le résultat." },
  ],
  "Macroéconomie": [
    { id: "macro-b1", label: "Production et PIB", pages: [1], rawText: "Le produit intérieur brut mesure la valeur des biens et services finaux produits sur un territoire pendant une période. Il sert à suivre l’activité économique, mais ne mesure pas à lui seul le bien-être ni la répartition des revenus.", keywords: ["PIB", "production", "territoire", "période"], concept: "Le PIB mesure la production finale réalisée sur un territoire pendant une période." },
    { id: "macro-b2", label: "Inflation et pouvoir d’achat", pages: [2], rawText: "L’inflation correspond à une hausse générale et durable des prix. Si les revenus nominaux progressent moins vite que les prix, le pouvoir d’achat diminue; l’évolution dépend donc des prix et des revenus.", keywords: ["inflation", "prix", "revenus", "pouvoir d’achat"], concept: "Une hausse des prix supérieure à celle des revenus réduit le pouvoir d’achat." },
  ],
  "Microéconomie": [
    { id: "micro-b1", label: "Offre et demande", pages: [1], rawText: "La demande représente les quantités que les consommateurs souhaitent acheter à différents prix. L’offre représente les quantités que les producteurs souhaitent vendre. Le prix d’équilibre égalise les quantités offertes et demandées.", keywords: ["demande", "offre", "prix", "équilibre"], concept: "Le prix d’équilibre égalise l’offre et la demande." },
    { id: "micro-b2", label: "Élasticité-prix", pages: [2], rawText: "L’élasticité-prix de la demande mesure la variation relative de la quantité demandée provoquée par une variation relative du prix. Sa valeur dépend notamment des substituts disponibles et de la part du budget consacrée au bien.", keywords: ["élasticité", "quantité demandée", "prix", "substituts"], concept: "L’élasticité mesure la réaction de la quantité demandée à une variation de prix." },
  ],
  "Droit": [
    { id: "droit-b1", label: "La règle de droit", pages: [1], rawText: "La règle de droit est une règle de conduite générale, impersonnelle et obligatoire, dont le respect peut être assuré par l’autorité publique. Elle se distingue notamment d’une règle morale par la possibilité d’une sanction étatique.", keywords: ["règle", "générale", "obligatoire", "sanction"], concept: "La règle de droit est obligatoire et peut être assortie d’une sanction publique." },
    { id: "droit-b2", label: "Le contrat", pages: [2], rawText: "Le contrat est un accord de volontés destiné à produire des effets de droit. Sa validité suppose notamment le consentement des parties, leur capacité, ainsi qu’un contenu licite et certain.", keywords: ["contrat", "accord", "consentement", "capacité"], concept: "Le contrat est un accord de volontés soumis à des conditions de validité." },
  ],
  "Mathématiques": [
    { id: "maths-b1", label: "Équations du premier degré", pages: [1], rawText: "Pour résoudre une équation du premier degré, on effectue la même opération sur les deux membres afin d’isoler l’inconnue. Pour ax + b = c, si a est non nul, la solution est x = (c − b) / a.", keywords: ["équation", "inconnue", "membres", "solution"], concept: "On isole l’inconnue en conservant l’égalité des deux membres." },
    { id: "maths-b2", label: "Pourcentages et variations", pages: [2], rawText: "Une variation en pourcentage se calcule en divisant la variation par la valeur initiale, puis en multipliant par 100. Le coefficient multiplicateur associé à une hausse de t% est 1 + t/100.", keywords: ["variation", "pourcentage", "valeur initiale", "coefficient"], concept: "Le taux de variation compare la variation à la valeur initiale." },
  ],
};

let dbPromise;
let pdfDbPromise;
let persistQueue = Promise.resolve();
let pdfJsPromise;

function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([pdfjsLib, worker]) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjsLib;
    }).catch((error) => {
      pdfJsPromise = null;
      throw error;
    });
  }
  return pdfJsPromise;
}

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, undefined, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("kv")) database.createObjectStore("kv");
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function getPdfDb() {
  if (!pdfDbPromise) {
    pdfDbPromise = openDB(PDF_DB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("pdfs")) database.createObjectStore("pdfs", { keyPath: "id" });
      },
    }).catch((error) => {
      pdfDbPromise = null;
      throw error;
    });
  }
  return pdfDbPromise;
}

const useStore = create((set, get) => ({
  hydrated: false,
  storageError: null,
  state: {
    demoLoaded: false,
    progress: {},
    errors: [],
    mediaByModule: {},
    professors: [],
    studyTasks: [],
  },
  async hydrate() {
    try {
      const saved = await (await getDb()).get("kv", "state");
      if (saved) set({ state: { ...get().state, ...saved } });
      set({ storageError: null });
    } catch (error) {
      console.error("Impossible de lire les données enregistrées.", error);
      set({ storageError: "Le stockage local est indisponible. L’application fonctionne en mémoire; les changements ne seront pas conservés." });
    } finally {
      set({ hydrated: true });
    }
  },
  async persist() {
    persistQueue = persistQueue.then(async () => {
      await (await getDb()).put("kv", get().state, "state");
      set({ storageError: null });
    }).catch((error) => {
      console.error("Impossible d’enregistrer les données localement.", error);
      set({ storageError: "Enregistrement local impossible. Vérifie l’espace disponible et les autorisations du navigateur." });
    });
    await persistQueue;
  },
  async listPdfs() {
    const pdfDatabase = await getPdfDb();
    const storedPdfs = await pdfDatabase.getAll("pdfs");
    if (storedPdfs.length) return storedPdfs;

    const legacyDatabase = await getDb();
    if (!legacyDatabase.objectStoreNames.contains("pdfs")) return [];
    const legacyPdfs = await legacyDatabase.getAll("pdfs");
    if (!legacyPdfs.length) return [];
    const copyTransaction = pdfDatabase.transaction("pdfs", "readwrite");
    await Promise.all(legacyPdfs.map((pdf) => copyTransaction.store.put(pdf)));
    await copyTransaction.done;
    const removeTransaction = legacyDatabase.transaction("pdfs", "readwrite");
    await Promise.all(legacyPdfs.map((pdf) => removeTransaction.store.delete(pdf.id)));
    await removeTransaction.done;
    return legacyPdfs;
  },
  async savePdf(pdf) {
    await (await getPdfDb()).put("pdfs", pdf);
  },
  async deletePdf(id) {
    await (await getPdfDb()).delete("pdfs", id);
  },
}));

function TopBar({ title, onBack }) {
  return <header className="card mb-3 flex items-center justify-between gap-3">
    <div><div className="text-xl font-black">{title}</div><div className="small hint">Mobile-first • Mode sombre</div></div>
    {onBack && <button className="btn w-auto px-3" style={{ width: "auto" }} onClick={onBack} aria-label="Retour">←</button>}
  </header>;
}

function Progress({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return <section className="card mt-3">
    <div className="flex items-center justify-between"><strong>Progression</strong><span className="small">{pct}% — {done}/{total} blocs validés</span></div>
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-primary to-ok" style={{ width: `${pct}%` }} /></div>
  </section>;
}

function StudyPlanner() {
  const tasks = useStore((store) => store.state.studyTasks || []);
  const [title, setTitle] = useState("");
  const [moduleName, setModuleName] = useState(MODULES[0]);
  const [dueDate, setDueDate] = useState("");
  const completedCount = tasks.filter((task) => task.done).length;
  const orderedTasks = tasks.slice().sort((a, b) => {
    if (a.done !== b.done) return Number(a.done) - Number(b.done);
    if (!a.dueDate) return b.dueDate ? 1 : a.createdAt - b.createdAt;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  });
  const [localToday] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });

  function saveTasks(nextTasks) {
    useStore.setState((store) => ({ state: { ...store.state, studyTasks: nextTasks } }));
    useStore.getState().persist();
  }

  function addTask(event) {
    event.preventDefault();
    const text = title.trim();
    if (!text) return;
    saveTasks([{ id: crypto.randomUUID(), title: text, module: moduleName, dueDate, done: false, createdAt: Date.now() }, ...tasks]);
    setTitle("");
    setDueDate("");
  }

  return <section className="card mt-4">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-xl font-black">🗓️ Plan de révision</h2><p className="small hint mt-1">Petites tâches, échéances et progression sauvegardées ici.</p></div>
      <span className="small shrink-0">{completedCount}/{tasks.length} terminées</span>
    </div>
    <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={addTask}>
      <label className="small hint sm:col-span-2" htmlFor="study-task-title">Que veux-tu réviser ?</label>
      <input id="study-task-title" className="w-full rounded-xl border border-white/10 bg-black/20 p-3 sm:col-span-2" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex. Revoir le chapitre sur le bilan" maxLength={120} required />
      <label className="small hint" htmlFor="study-task-module">Matière</label>
      <label className="small hint" htmlFor="study-task-date">Échéance (facultative)</label>
      <select id="study-task-module" className="w-full rounded-xl border border-white/10 bg-card p-3" value={moduleName} onChange={(event) => setModuleName(event.target.value)}>
        {MODULES.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
      </select>
      <input id="study-task-date" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="date" min={localToday} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
      <button className="btn btnPrimary sm:col-span-2" disabled={!title.trim()}>Ajouter à mon plan</button>
    </form>
    <div className="mt-3 grid gap-2">
      {orderedTasks.map((task) => <article className={`card flex items-start gap-3 ${task.done ? "opacity-70" : ""}`} key={task.id}>
        <button className={`btn w-auto px-3 py-1 ${task.done ? "btnOk" : ""}`} type="button" aria-label={task.done ? `Marquer comme à faire : ${task.title}` : `Marquer comme terminée : ${task.title}`} aria-pressed={task.done} onClick={() => saveTasks(tasks.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))}>{task.done ? "✓" : "○"}</button>
        <div className="min-w-0 flex-1">
          <div className={`font-bold ${task.done ? "line-through" : ""}`}>{task.title}</div>
          <div className="small hint mt-1">{task.module}{task.dueDate ? ` · Pour le ${task.dueDate}` : " · Sans échéance"}{!task.done && task.dueDate && task.dueDate < localToday ? " · En retard" : ""}</div>
        </div>
        <button className="btn btnDanger w-auto px-3 py-1" type="button" aria-label={`Supprimer la tâche : ${task.title}`} onClick={() => saveTasks(tasks.filter((item) => item.id !== task.id))}>×</button>
      </article>)}
      {tasks.length === 0 && <p className="small hint">Ton plan est vide. Ajoute une tâche pour commencer.</p>}
    </div>
  </section>;
}

function normalizeSearch(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr");
}

function PdfLibrary() {
  const [documents, setDocuments] = useState([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = async () => {
    try {
      const saved = await useStore.getState().listPdfs();
      setDocuments(saved.map(({ id, name, size, pageCount, uploadedAt, pages }) => ({ id, name, size, pageCount, uploadedAt, pages })));
      setError("");
    } catch (cause) {
      console.error("Impossible de charger les PDF enregistrés.", cause);
      setError("Impossible d’accéder aux PDF enregistrés dans ce navigateur.");
    }
  };
  useEffect(() => {
    let cancelled = false;
    async function loadDocuments() {
      try {
        const saved = await useStore.getState().listPdfs();
        if (cancelled) return;
        setDocuments(saved.map(({ id, name, size, pageCount, uploadedAt, pages }) => ({ id, name, size, pageCount, uploadedAt, pages })));
        setError("");
      } catch (cause) {
        if (cancelled) return;
        console.error("Impossible de charger les PDF enregistrés.", cause);
        setError("Impossible d’accéder aux PDF enregistrés dans ce navigateur.");
      }
    }
    loadDocuments();
    return () => { cancelled = true; };
  }, []);

  const results = useMemo(() => {
    const terms = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return documents.flatMap((document) => {
      const pages = document.pages || [];
      return pages.flatMap((page) => {
        const normalized = normalizeSearch(page.text);
        if (!terms.every((term) => normalized.includes(term))) return [];
        const firstTermIndex = Math.min(...terms.map((term) => {
          const index = normalized.indexOf(term);
          return index < 0 ? normalized.length : index;
        }));
        const start = Math.max(0, firstTermIndex - 75);
        return [{ document, page: page.number, excerpt: `${start ? "…" : ""}${page.text.slice(start, start + 220).trim()}${start + 220 < page.text.length ? "…" : ""}` }];
      });
    }).slice(0, 100);
  }, [documents, query]);

  async function importPdf(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLocaleLowerCase("fr").endsWith(".pdf")) {
      setError("Choisis un fichier PDF.");
      input.value = "";
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setError("Le PDF doit faire 30 Mo maximum.");
      input.value = "";
      return;
    }
    setBusy(true);
    setError("");
    let loadingTask;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdfjsLib = await loadPdfJs();
      loadingTask = pdfjsLib.getDocument({ data: bytes });
      const pdf = await loadingTask.promise;
      if (pdf.numPages > 500) throw new Error("Ce PDF dépasse la limite de 500 pages.");
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        const text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
        pages.push({ number, text });
      }
      if (!pages.some((page) => page.text)) {
        throw new Error("Aucun texte sélectionnable trouvé. Ce PDF semble être un scan; l’OCR n’est pas encore disponible.");
      }
      await useStore.getState().savePdf({
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        pageCount: pdf.numPages,
        uploadedAt: Date.now(),
        pages,
      });
      await refresh();
      setQuery("");
    } catch (cause) {
      console.error("Impossible d’importer ou de lire le PDF.", cause);
      setError(cause?.message || "Impossible de lire ce PDF. Vérifie qu’il n’est pas endommagé ou protégé par mot de passe.");
    } finally {
      try {
        await loadingTask?.destroy();
      } catch (cause) {
        console.error("Impossible de libérer proprement le document PDF.", cause);
        setError("Le traitement est terminé, mais le PDF n’a pas pu être libéré proprement. Recharge la page si le problème continue.");
      } finally {
        setBusy(false);
        input.value = "";
      }
    }
  }

  async function removePdf(id) {
    try {
      await useStore.getState().deletePdf(id);
      await refresh();
    } catch (cause) {
      console.error("Impossible de supprimer le PDF.", cause);
      setError("Impossible de supprimer ce PDF depuis le stockage local.");
    }
  }

  return <section className="card mt-4">
    <h2 className="text-xl font-black">📄 Ajouter un PDF et chercher dedans</h2>
    <p className="small hint mt-1">Le PDF est lu dans ce navigateur; seul son texte extrait est conservé localement, jamais envoyé à un serveur. Fichiers jusqu’à 30 Mo et 500 pages. Les PDF scannés nécessitent l’OCR, pas encore disponible.</p>
    <label className="mt-3 block font-bold" htmlFor="course-pdf">Importer un support PDF</label>
    <input id="course-pdf" className="mt-2 block w-full text-sm" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={importPdf} />
    {busy && <p className="mt-2 text-sm text-primary" role="status">Lecture du PDF…</p>}
    {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    <label className="mt-4 block font-bold" htmlFor="pdf-search">Rechercher un terme dans tes PDF</label>
    <input id="pdf-search" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex. bilan, coût fixe, contrat…" />
    <div className="mt-3 grid gap-2">
      {documents.length === 0 && <p className="small hint">Aucun PDF importé dans ce navigateur.</p>}
      {results.map((result, index) => <article className="card" key={`${result.document.id}-${result.page}-${index}`}>
        <div className="flex items-start justify-between gap-3"><strong>{result.document.name}</strong><span className="small shrink-0">Page {result.page}</span></div>
        <p className="hint mt-2">{result.excerpt}</p>
      </article>)}
      {query.trim() && documents.length > 0 && results.length === 0 && <p className="small hint">Aucun résultat dans les PDF importés.</p>}
    </div>
    {documents.length > 0 && <div className="mt-4">
      <h3 className="font-bold">Mes PDF ({documents.length})</h3>
      {documents.map((document) => <div className="mt-2 flex items-center justify-between gap-3 border-t border-white/10 pt-2" key={document.id}>
        <span className="min-w-0 truncate small hint">{document.name} · {document.pageCount} pages</span>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer ${document.name}`} onClick={() => removePdf(document.id)}>Supprimer</button>
      </div>)}
    </div>}
  </section>;
}

function ProfessorSearch() {
  const professors = useStore((store) => store.state.professors || []);
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const matchingProfessors = professors.filter((professor) =>
    normalizeSearch(`${professor.name} ${professor.course}`).includes(normalizeSearch(query.trim())));
  const onlineQuery = encodeURIComponent(`${query || "professeurs gestion S1"} USMBA Fès`);
  const officialQuery = encodeURIComponent(`site:usmba.ac.ma ${query || "enseignants gestion"}`);
  const updateProfessors = (next) => {
    useStore.setState((store) => ({ state: { ...store.state, professors: next } }));
    useStore.getState().persist();
  };
  function addProfessor(event) {
    event.preventDefault();
    const professorName = name.trim();
    if (!professorName) {
      setError("Saisis le nom du professeur.");
      return;
    }
    let source = "";
    if (sourceUrl.trim()) {
      try {
        const parsed = new URL(sourceUrl.trim());
        if (parsed.protocol !== "https:" || !(parsed.hostname === "usmba.ac.ma" || parsed.hostname.endsWith(".usmba.ac.ma"))) {
          setError("Pour ajouter une source, utilise une page officielle HTTPS de l’USMBA (usmba.ac.ma).");
          return;
        }
        source = parsed.href;
      } catch {
        setError("Le lien source n’est pas valide.");
        return;
      }
    }
    updateProfessors([{ id: crypto.randomUUID(), name: professorName, course: course.trim(), source }, ...professors]);
    setName("");
    setCourse("");
    setSourceUrl("");
    setError("");
  }

  return <section className="card mt-4">
    <h2 className="text-xl font-black">🔎 Professeurs de Gestion S1 — USMBA</h2>
    <p className="small hint mt-1">L’app n’a pas accès à un annuaire officiel complet. Lance une recherche web (dont les pages officielles USMBA) ou ajoute ici les noms que tu connais. Les entrées restent privées dans ce navigateur et ne sont pas partagées.</p>
    <label className="mt-3 block font-bold" htmlFor="professor-search">Chercher un nom ou une matière</label>
    <input id="professor-search" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, comptabilité, économie…" />
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <a className="btn btnPrimary text-center no-underline" href={`https://www.google.com/search?q=${officialQuery}`} target="_blank" rel="noreferrer">Chercher sur le site officiel USMBA</a>
      <a className="btn text-center no-underline" href={`https://www.google.com/search?q=${onlineQuery}`} target="_blank" rel="noreferrer">Chercher sur le Web</a>
    </div>
    <form className="mt-4 grid gap-2" onSubmit={addProfessor}>
      <h3 className="font-bold">Ajouter à mon annuaire privé</h3>
      <label className="small hint" htmlFor="professor-name">Nom du professeur</label>
      <input id="professor-name" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nom complet" />
      <label className="small hint" htmlFor="professor-course">Cours / matière (facultatif)</label>
      <input id="professor-course" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={course} onChange={(event) => setCourse(event.target.value)} placeholder="Ex. Comptabilité générale" />
      <label className="small hint" htmlFor="professor-source">Lien officiel USMBA (facultatif)</label>
      <input id="professor-source" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://…usmba.ac.ma/…" />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <button className="btn btnOk" disabled={!name.trim()}>Ajouter le professeur</button>
    </form>
    <div className="mt-3 grid gap-2">
      {matchingProfessors.map((professor) => <article className="card flex items-start justify-between gap-3" key={professor.id}>
        <div><strong>{professor.name}</strong>{professor.course && <p className="small hint mt-1">{professor.course}</p>}{professor.source && <a className="small hint mt-1 block underline" href={professor.source} target="_blank" rel="noreferrer">Source officielle USMBA</a>}</div>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer ${professor.name}`} onClick={() => updateProfessors(professors.filter((item) => item.id !== professor.id))}>Supprimer</button>
      </article>)}
      {query.trim() && matchingProfessors.length === 0 && <p className="small hint">Aucune entrée correspondante dans ton annuaire privé.</p>}
    </div>
  </section>;
}

function MediaPanel({ moduleName }) {
  const saved = useStore((s) => s.state.mediaByModule[moduleName] || EMPTY_MEDIA);
  const [summary, setSummary] = useState("");
  const [url, setUrl] = useState("");
  const [mediaError, setMediaError] = useState("");
  const update = (patch) => {
    useStore.setState((s) => ({
      state: { ...s.state, mediaByModule: { ...s.state.mediaByModule, [moduleName]: { ...saved, ...patch } } },
    }));
    useStore.getState().persist();
  };
  return <section className="card mt-3">
    <h2 className="font-black">Médiathèque & résumés</h2>
    <p className="small hint mt-1">Notes, vidéos et images sont conservées sur cet appareil.</p>
    <label className="mt-3 block font-bold" htmlFor="summary">Résumé du chapitre</label>
    <textarea id="summary" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Titres, points clés, formules…" />
    <button className="btn btnPrimary mt-2" disabled={!summary.trim()} onClick={() => {
      const text = summary.trim();
      if (!text) return;
      update({ summaries: [...saved.summaries, { id: crypto.randomUUID(), text }] });
      setSummary("");
    }}>Ajouter le résumé</button>
    <div className="mt-3 grid gap-2">{saved.summaries.length ? saved.summaries.slice().reverse().map((item) =>
      <article className="card flex items-start justify-between gap-3 whitespace-pre-wrap" key={item.id}>
        <span>{item.text}</span>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label="Supprimer le résumé" onClick={() => update({ summaries: saved.summaries.filter((summaryItem) => summaryItem.id !== item.id) })}>×</button>
      </article>) : <p className="small hint">Aucun résumé pour le moment.</p>}</div>
    <label className="mt-4 block font-bold" htmlFor="video-url">Vidéo de cours (YouTube)</label>
    <input id="video-url" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/…" />
    <button className="btn btnOk mt-2" disabled={!url.trim()} onClick={() => {
      const value = url.trim();
      if (!value) return;
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:" || !["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"].includes(parsed.hostname)) {
          setMediaError("Entre un lien HTTPS valide provenant de YouTube.");
          return;
        }
        update({ links: [...saved.links, { id: crypto.randomUUID(), url: parsed.href }] });
        setUrl("");
        setMediaError("");
      } catch {
        setMediaError("Ce lien n’est pas valide.");
      }
    }}>Ajouter la vidéo</button>
    <div className="mt-2 grid gap-2">{saved.links.map((link) =>
      <div className="flex items-center justify-between gap-3" key={link.id}>
        <a className="hint min-w-0 truncate underline" href={link.url} target="_blank" rel="noreferrer">Ouvrir la vidéo</a>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label="Supprimer le lien vidéo" onClick={() => update({ links: saved.links.filter((savedLink) => savedLink.id !== link.id) })}>×</button>
      </div>)}</div>
    {mediaError && <p className="mt-2 text-sm text-danger" role="alert">{mediaError}</p>}
    <label className="mt-4 block font-bold" htmlFor="media-files">Photos & schémas</label>
    <p className="small hint mt-1">Images uniquement, 8 Mo maximum par fichier.</p>
    <input id="media-files" className="mt-2 block w-full text-sm" type="file" accept="image/*" multiple onChange={async (e) => {
      const input = e.currentTarget;
      const files = Array.from(input.files || []);
      if (files.some((file) => !file.type.startsWith("image/") || file.size > 8 * 1024 * 1024)) {
        setMediaError("Chaque fichier doit être une image de 8 Mo maximum.");
        input.value = "";
        return;
      }
      try {
        const assets = await Promise.all(files.map((file) => new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ id: crypto.randomUUID(), name: file.name, dataUrl: reader.result });
          reader.onerror = () => reject(reader.error || new Error("Lecture du fichier impossible."));
          reader.readAsDataURL(file);
        })));
        update({ assets: [...saved.assets, ...assets] });
        setMediaError("");
      } catch (error) {
        console.error("Impossible de lire l’image choisie.", error);
        setMediaError("Impossible de lire cette image. Essaie un autre fichier.");
      } finally {
        input.value = "";
      }
    }} />
    <div className="mt-3 grid grid-cols-2 gap-2">{saved.assets.map((asset) =>
      <div className="card p-2" key={asset.id}>
        <img className="w-full rounded-lg" src={asset.dataUrl} alt={asset.name} />
        <div className="mt-1 flex items-center justify-between gap-2">
          <div className="small truncate">{asset.name}</div>
          <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer ${asset.name}`} onClick={() => update({ assets: saved.assets.filter((savedAsset) => savedAsset.id !== asset.id) })}>×</button>
        </div>
      </div>)}</div>
  </section>;
}

function Quiz({ block, enabled, onPass, onFail }) {
  const questions = useMemo(() => [
    { id: `${block.id}-1`, text: "Quelle idée est au cœur de ce passage ?", choices: [block.concept, "Les notions citées n’ont aucun effet l’une sur l’autre.", "Il faut ignorer les définitions et les conditions.", "Le passage affirme le contraire de son explication."], answer: 0 },
    { id: `${block.id}-2`, text: "Cite un mot-clé présent dans le passage.", short: true },
    { id: `${block.id}-3`, text: "Quelle affirmation correspond au passage ?", choices: [block.concept, "Les mots-clés ne figurent pas dans l’extrait.", "On peut supprimer une condition sans effet.", "Aucune notion ne peut être expliquée."], answer: 0 },
  ], [block]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const allAnswered = questions.every((question) => (answers[question.id] || "").trim());
  function submit() {
    if (!allAnswered) {
      setSubmitted(true);
      return;
    }
    const details = questions.map((question) => {
      const answer = answers[question.id] || "";
      const ok = question.short
        ? block.keywords.some((word) => answer.toLocaleLowerCase("fr").includes(word.toLocaleLowerCase("fr")))
        : Number(answer) === question.answer;
      return { questionId: question.id, answer, ok };
    });
    const correct = details.filter((item) => item.ok).length;
    const passed = correct >= 2;
    const value = { correct, passed, details };
    setResult(value);
    if (passed) onPass();
    else onFail(value);
  }
  function retry() {
    setAnswers({});
    setResult(null);
    setSubmitted(false);
  }
  return <section className="card mt-3">
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-black">🔥 Le Grill du Pote</h2><p className="small hint mt-1">3 questions — au moins 2/3 pour passer.</p></div><span className="small">{enabled ? "✅ Débloqué" : "⛔ Recopie d’abord"}</span></div>
    <div className="mt-3 grid gap-3">{questions.map((question) => <fieldset className="card p-3" key={question.id}>
      <legend className="font-bold">{question.text}</legend>
      {question.short ? <input aria-label={question.text} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" disabled={!enabled || !!result} value={answers[question.id] || ""} onChange={(e) => { setAnswers({ ...answers, [question.id]: e.target.value }); setSubmitted(false); }} placeholder="Écris ta réponse…" /> :
        question.choices.map((choice, index) => <label className="mt-2 flex gap-2" key={choice}><input type="radio" name={question.id} disabled={!enabled || !!result} checked={answers[question.id] === String(index)} onChange={() => { setAnswers({ ...answers, [question.id]: String(index) }); setSubmitted(false); }} /><span className="hint">{choice}</span></label>)}
    </fieldset>)}</div>
    {submitted && !allAnswered && <p className="mt-2 text-sm text-danger" role="alert">Réponds aux trois questions avant de valider.</p>}
    <button className="btn btnPrimary mt-3" disabled={!enabled || !!result} onClick={submit}>Valider mes réponses</button>
    {result && <div className="mt-3">
      <p className="hint">{result.passed ? "Bien joué, tu passes. 🚀" : "Pas encore : relis le cours et retente le quiz."} Résultat : {result.correct}/3</p>
      {!result.passed && <button className="btn mt-2" onClick={retry}>Réessayer le quiz</button>}
    </div>}
  </section>;
}

function StudyPage({ moduleName, onBack }) {
  const { state, persist } = useStore();
  const moduleBlocks = BLOCKS_BY_MODULE[moduleName] || [];
  const progress = state.progress[moduleName] || { validatedBlocks: [], notesDoneByBlock: {} };
  const [index, setIndex] = useState(() => {
    const firstUnvalidated = moduleBlocks.findIndex((item) => !progress.validatedBlocks.includes(item.id));
    return firstUnvalidated === -1 ? Math.max(0, moduleBlocks.length - 1) : firstUnvalidated;
  });
  const block = moduleBlocks[index];
  const completed = progress.validatedBlocks.includes(block?.id);
  function updateProgress(change) {
    useStore.setState((store) => {
      const old = store.state.progress[moduleName] || { validatedBlocks: [], notesDoneByBlock: {} };
      return { state: { ...store.state, progress: { ...store.state.progress, [moduleName]: { ...old, ...change } } } };
    });
    persist();
  }
  function validate() {
    if (!block) return;
    updateProgress({ validatedBlocks: progress.validatedBlocks.includes(block.id) ? progress.validatedBlocks : [...progress.validatedBlocks, block.id] });
    setIndex((current) => Math.min(current + 1, moduleBlocks.length - 1));
  }
  if (!block) return <main className="p-4"><TopBar title={moduleName} onBack={onBack} /><div className="card hint">Aucun bloc de cours disponible dans la démo pour ce module.</div></main>;
  return <main className="mx-auto max-w-3xl p-4">
    <TopBar title={moduleName} onBack={onBack} />
    <Progress done={progress.validatedBlocks.length} total={moduleBlocks.length} />
    <section className="card mt-3"><h2 className="text-lg font-black">{block.label}</h2><p className="small hint mt-1">Page(s) (démo) : {block.pages.join(", ")}</p><p className="hint mt-3">{block.rawText}</p></section>
    <section className="card mt-3"><h2 className="font-black">📓 À noter dans le cahier</h2><p className="small hint mt-1">Recopie fidèlement l’extrait affiché avant le quiz.</p>
      <button className={`btn mt-3 ${progress.notesDoneByBlock[block.id] ? "btnOk" : "btnPrimary"}`} disabled={!!progress.notesDoneByBlock[block.id]} onClick={() => updateProgress({ notesDoneByBlock: { ...progress.notesDoneByBlock, [block.id]: true } })}>{progress.notesDoneByBlock[block.id] ? "C’est noté ✅" : "C’est noté ! (obligatoire)"}</button>
    </section>
    {completed ? <div className="card mt-3 text-ok">Bloc validé ✅</div> : <Quiz key={block.id} block={block} enabled={!!progress.notesDoneByBlock[block.id]} onPass={validate} onFail={(result) => {
      const errors = result.details.filter((item) => !item.ok).map((item) => ({ at: Date.now(), module: moduleName, blockId: block.id, ...item }));
      useStore.setState((store) => ({ state: { ...store.state, errors: [...errors, ...store.state.errors].slice(0, 500) } }));
      persist();
    }} />}
    <MediaPanel moduleName={moduleName} />
    {index > 0 && <button className="btn mt-3" onClick={() => setIndex((current) => Math.max(0, current - 1))}>← Bloc précédent</button>}
  </main>;
}

export function App() {
  const hydrated = useStore((s) => s.hydrated);
  const storageError = useStore((s) => s.storageError);
  const progressByModule = useStore((s) => s.state.progress);
  const hydrate = useStore((s) => s.hydrate);
  const persist = useStore((s) => s.persist);
  const [selected, setSelected] = useState(null);
  useEffect(() => { hydrate(); }, [hydrate]);
  useEffect(() => {
    if (!hydrated || useStore.getState().state.demoLoaded) return;
    useStore.setState((store) => ({ state: { ...store.state, demoLoaded: true } }));
    persist();
  }, [hydrated, persist]);
  if (!hydrated) return <main className="mx-auto max-w-3xl p-4"><div className="card" role="status">Chargement…</div></main>;
  const storageNotice = storageError && <div className="card mb-3 border-danger text-sm text-danger" role="alert">{storageError}</div>;
  if (selected) return <>{storageNotice}<StudyPage moduleName={selected} onBack={() => setSelected(null)} /></>;
  return <main className="mx-auto max-w-3xl p-4">
    {storageNotice}
    <header className="card mb-4"><h1 className="text-2xl font-black">S1 Survival Mode</h1><p className="hint mt-1">Tes cours, tes PDF et tes recherches au même endroit.</p></header>
    <p className="small hint mb-3">Les cours intégrés sont des exemples, pas des extraits de tes supports. Notes, progression, PDF analysés et annuaire privé sont conservés dans ce navigateur.</p>
    <StudyPlanner />
    <PdfLibrary />
    <ProfessorSearch />
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{MODULES.map((moduleName) => {
      const total = BLOCKS_BY_MODULE[moduleName]?.length || 0;
      const done = progressByModule[moduleName]?.validatedBlocks?.length || 0;
      return <button key={moduleName} className="card text-left transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setSelected(moduleName)}>
      <div className="text-lg font-black">{moduleName}</div><div className="small hint mt-1">{done}/{total} blocs validés · Ouvrir le cours</div>
    </button>;
    })}</div>
  </main>;
}
