import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { openDB } from "idb";
import { createWorker, OEM } from "tesseract.js";

const DEFAULT_SUBJECTS = Array.from({ length: 7 }, (_, index) => ({
  id: `subject-${index + 1}`,
  name: `Module ${index + 1}`,
}));
const QUIZ_TYPES = ["QCM", "Exercices longs", "Définitions", "Calculs", "Étude de cas"];
const DB_NAME = "s1-survival-mode-db";
const PDF_DB_NAME = "s1-survival-mode-pdfs";
const EMPTY_MEDIA = { summaries: [], links: [], assets: [] };
const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};
const EMPTY_SUBJECT_DATA = { tds: [], patterns: [], questions: [] };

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
    subjects: DEFAULT_SUBJECTS,
    subjectWork: {},
    quizScores: {},
    examDate: "",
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

function StudyPlanner() {
  const tasks = useStore((store) => store.state.studyTasks || EMPTY_ARRAY);
  const subjects = useStore((store) => store.state.subjects || DEFAULT_SUBJECTS);
  const scores = useStore((store) => store.state.quizScores || EMPTY_OBJECT);
  const examDate = useStore((store) => store.state.examDate || "");
  const subjectWork = useStore((store) => store.state.subjectWork || EMPTY_OBJECT);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || "");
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
  const examDays = examDate ? Math.ceil((new Date(`${examDate}T00:00:00`) - new Date(`${localToday}T00:00:00`)) / 86400000) : null;
  const triage = subjects.map((subject) => ({ subject, score: scores[subject.id] }))
    .filter((entry) => entry.score && entry.score.total > 0)
    .sort((a, b) => a.score.correct / a.score.total - b.score.correct / b.score.total)
    .slice(0, 3);

  function saveTasks(nextTasks) {
    useStore.setState((store) => ({ state: { ...store.state, studyTasks: nextTasks } }));
    useStore.getState().persist();
  }

  function addTask(event) {
    event.preventDefault();
    const text = title.trim();
    if (!text) return;
    saveTasks([{ id: crypto.randomUUID(), title: text, subjectId, dueDate, done: false, createdAt: Date.now() }, ...tasks]);
    setTitle("");
    setDueDate("");
  }

  function saveExamDate(event) {
    useStore.setState((store) => ({ state: { ...store.state, examDate: event.target.value } }));
    useStore.getState().persist();
  }

  function addSuggestedTask(subject) {
    const firstTd = subjectWork[subject.id]?.tds?.[0];
    const savedQuestions = subjectWork[subject.id]?.questions || [];
    const taskTitle = firstTd
      ? `Faire le TD : ${firstTd.title}`
      : savedQuestions.length
        ? `Quiz à froid (${savedQuestions.length} questions) : ${subject.name}`
        : `Créer 3 questions de révision : ${subject.name}`;
    if (tasks.some((task) => !task.done && task.subjectId === subject.id && task.title === taskTitle)) return;
    const deadline = examDate && examDays !== null && examDays > 0 ? new Date(Date.now() + Math.max(0, examDays - 1) * 86400000) : null;
    const due = deadline ? `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, "0")}-${String(deadline.getDate()).padStart(2, "0")}` : "";
    saveTasks([{ id: crypto.randomUUID(), title: taskTitle, subjectId: subject.id, dueDate: due, done: false, createdAt: Date.now() }, ...tasks]);
  }

  return <section className="card mt-4">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-xl font-black">🗓️ Plan de révision & priorités</h2><p className="small hint mt-1">Tes résultats au quiz aident à choisir quoi réviser d’abord.</p></div>
      <span className="small shrink-0">{completedCount}/{tasks.length} terminées</span>
    </div>
    <label className="mt-3 block font-bold" htmlFor="exam-date">Date de l’examen (facultative)</label>
    <input id="exam-date" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="date" min={localToday} value={examDate} onChange={saveExamDate} />
    {examDays !== null && <p className="small hint mt-2">{examDays < 0 ? "La date d’examen est passée." : examDays === 0 ? "Examen aujourd’hui." : `Examen dans ${examDays} jour${examDays === 1 ? "" : "s"}.`}</p>}
    {triage.length > 0 && <div className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-3">
      <h3 className="font-bold">À revoir en priorité</h3>
      {triage.map(({ subject, score }) => <div className="mt-2 flex items-center justify-between gap-3" key={subject.id}>
        <span className="small">{subject.name} · {Math.round(score.correct / score.total * 100)}% au dernier quiz ({score.correct}/{score.total})</span>
        <button className="btn btnPrimary w-auto px-3 py-1" type="button" onClick={() => addSuggestedTask(subject)}>Ajouter un drill</button>
      </div>)}
      {examDays !== null && examDays >= 0 && <p className="small hint mt-2">Priorités basées sur tes scores récents{examDays > 0 ? ` et l’examen dans ${examDays} jours` : ""}.</p>}
    </div>}
    <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={addTask}>
      <label className="small hint sm:col-span-2" htmlFor="study-task-title">Que veux-tu réviser ?</label>
      <input id="study-task-title" className="w-full rounded-xl border border-white/10 bg-black/20 p-3 sm:col-span-2" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex. Revoir le chapitre sur le bilan" maxLength={120} required />
      <label className="small hint" htmlFor="study-task-module">Matière</label>
      <label className="small hint" htmlFor="study-task-date">Échéance (facultative)</label>
      <select id="study-task-module" className="w-full rounded-xl border border-white/10 bg-card p-3" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
        {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
      </select>
      <input id="study-task-date" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="date" min={localToday} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
      <button className="btn btnPrimary sm:col-span-2" disabled={!title.trim()}>Ajouter à mon plan</button>
    </form>
    <div className="mt-3 grid gap-2">
      {orderedTasks.map((task) => <article className={`card flex items-start gap-3 ${task.done ? "opacity-70" : ""}`} key={task.id}>
        <button className={`btn w-auto px-3 py-1 ${task.done ? "btnOk" : ""}`} type="button" aria-label={task.done ? `Marquer comme à faire : ${task.title}` : `Marquer comme terminée : ${task.title}`} aria-pressed={task.done} onClick={() => saveTasks(tasks.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))}>{task.done ? "✓" : "○"}</button>
        <div className="min-w-0 flex-1">
          <div className={`font-bold ${task.done ? "line-through" : ""}`}>{task.title}</div>
          <div className="small hint mt-1">{subjects.find((subject) => subject.id === task.subjectId)?.name || "Matière supprimée"}{task.dueDate ? ` · Pour le ${task.dueDate}` : " · Sans échéance"}{!task.done && task.dueDate && task.dueDate < localToday ? " · En retard" : ""}</div>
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
  const [ocrLanguage, setOcrLanguage] = useState("fra+ara");
  const [ocrProgress, setOcrProgress] = useState("");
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
      const needsOcr = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        const text = content.items.map((item) => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
        pages.push({ number, text, confidence: text ? 100 : null, ocr: false });
        if (text.replace(/\s/g, "").length < 20) needsOcr.push(number);
      }
      if (needsOcr.length) {
        setOcrProgress(`OCR local : préparation (${needsOcr.length} page${needsOcr.length === 1 ? "" : "s"})…`);
        const baseUrl = import.meta.env.BASE_URL;
        const worker = await createWorker(ocrLanguage, OEM.LSTM_ONLY, {
          workerPath: `${baseUrl}ocr/worker.min.js`,
          corePath: `${baseUrl}ocr/core`,
          langPath: `${baseUrl}ocr/lang`,
          gzip: true,
          logger: (status) => {
            if (status.status === "recognizing text") {
              setOcrProgress(`OCR local : page ${status.page || ""}… ${Math.round((status.progress || 0) * 100)}%`);
            }
          },
        });
        try {
          for (const number of needsOcr) {
            setOcrProgress(`OCR local : page ${number}/${pdf.numPages}…`);
            const page = await pdf.getPage(number);
            const scale = Math.min(1.7, 2400 / Math.max(page.getViewport({ scale: 1 }).width, page.getViewport({ scale: 1 }).height));
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const context = canvas.getContext("2d");
            if (!context) throw new Error(`Impossible de préparer la page ${number} pour l’OCR.`);
            await page.render({ canvasContext: context, canvas, viewport }).promise;
            const { data } = await worker.recognize(canvas);
            pages[number - 1] = {
              ...pages[number - 1],
              text: data.text.replace(/\s+/g, " ").trim(),
              confidence: data.confidence,
              ocr: true,
            };
            canvas.width = 0;
            canvas.height = 0;
          }
        } finally {
          await worker.terminate();
        }
        setOcrProgress("");
      }
      if (!pages.some((page) => page.text)) {
        throw new Error("Aucun texte n’a pu être extrait, même après l’OCR. Essaie un scan plus net ou une autre langue.");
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
        setOcrProgress("");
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
    <p className="small hint mt-1">Le PDF est traité dans ce navigateur; le fichier original n’est pas envoyé ni conservé. Son texte extrait reste local. PDF de 30 Mo / 500 pages maximum. Les pages scannées sont lues en OCR local (français + arabe ou langue choisie). Le moteur et les modèles sont embarqués dans l’app.</p>
    <label className="mt-3 block font-bold" htmlFor="ocr-language">Langues OCR</label>
    <select id="ocr-language" className="mt-2 w-full rounded-xl border border-white/10 bg-card p-3" value={ocrLanguage} onChange={(event) => setOcrLanguage(event.target.value)} disabled={busy}>
      <option value="fra+ara">Français + arabe</option>
      <option value="fra">Français</option>
      <option value="ara">Arabe</option>
    </select>
    <label className="mt-3 block font-bold" htmlFor="course-pdf">Importer un support PDF</label>
    <input id="course-pdf" className="mt-2 block w-full text-sm" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={importPdf} />
    {busy && <p className="mt-2 text-sm text-primary" role="status">{ocrProgress || "Lecture du PDF…"}</p>}
    {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    <label className="mt-4 block font-bold" htmlFor="pdf-search">Rechercher un terme dans tes PDF</label>
    <input id="pdf-search" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ex. bilan, coût fixe, contrat…" />
    <div className="mt-3 grid gap-2">
      {documents.length === 0 && <p className="small hint">Aucun PDF importé dans ce navigateur.</p>}
      {results.map((result, index) => <article className="card" key={`${result.document.id}-${result.page}-${index}`}>
        <div className="flex items-start justify-between gap-3"><strong>{result.document.name}</strong><span className="small shrink-0">Page {result.page}</span></div>
        <p className="hint mt-2">{result.excerpt}</p>
        {result.document.pages[result.page - 1]?.ocr && <p className={`mt-2 text-sm ${result.document.pages[result.page - 1].confidence < 80 ? "text-danger" : "text-ok"}`} role={result.document.pages[result.page - 1].confidence < 80 ? "alert" : "status"}>
          OCR · confiance {Math.round(result.document.pages[result.page - 1].confidence)}%{result.document.pages[result.page - 1].confidence < 80 ? " — confiance faible; vérifie l’original, la recherche peut être inexacte." : ""}
        </p>}
      </article>)}
      {query.trim() && documents.length > 0 && results.length === 0 && <p className="small hint">Aucun résultat dans les PDF importés.</p>}
    </div>
    {documents.length > 0 && <div className="mt-4">
      <h3 className="font-bold">Mes PDF ({documents.length})</h3>
      {documents.map((document) => <div className="mt-2 flex items-center justify-between gap-3 border-t border-white/10 pt-2" key={document.id}>
        <span className="min-w-0 truncate small hint">{document.name} · {document.pageCount} pages{document.pages.some((page) => page.ocr && page.confidence < 80) ? " · ⚠️ OCR faible (<80%) sur une ou plusieurs pages" : ""}</span>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer ${document.name}`} onClick={() => removePdf(document.id)}>Supprimer</button>
      </div>)}
    </div>}
  </section>;
}

function ProfessorSearch() {
  const professors = useStore((store) => store.state.professors || EMPTY_ARRAY);
  const notices = useStore((store) => store.state.professorNotices || EMPTY_ARRAY);
  const subjects = useStore((store) => store.state.subjects || DEFAULT_SUBJECTS);
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || "");
  const [sourceUrl, setSourceUrl] = useState("");
  const [styles, setStyles] = useState([]);
  const [resourceUrl, setResourceUrl] = useState("");
  const [query, setQuery] = useState("");
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeUrl, setNoticeUrl] = useState("");
  const [resourceInputs, setResourceInputs] = useState({});
  const [error, setError] = useState("");
  const [noticeError, setNoticeError] = useState("");
  const searchTerm = query.trim() || "enseignants gestion avis FEG Fès";
  const onlineQuery = encodeURIComponent(`${searchTerm} USMBA Fès`);
  const officialQuery = encodeURIComponent(`site:usmba.ac.ma ${searchTerm}`);
  const matchingProfessors = professors.filter((professor) => normalizeSearch(`${professor.name} ${professor.course} ${(professor.styles || []).join(" ")}`).includes(normalizeSearch(query.trim())));
  const updateState = (patch) => {
    useStore.setState((store) => ({ state: { ...store.state, ...patch } }));
    useStore.getState().persist();
  };
  function addProfessor(event) {
    event.preventDefault();
    const professorName = name.trim();
    if (!professorName) {
      setError("Saisis le nom du professeur.");
      return;
    }
    const parsedUrls = [];
    for (const value of [sourceUrl, resourceUrl].filter(Boolean)) {
      try {
        const parsed = new URL(value.trim());
        if (parsed.protocol !== "https:") throw new Error("Seuls les liens HTTPS sont acceptés.");
        if (value === sourceUrl && !(parsed.hostname === "usmba.ac.ma" || parsed.hostname.endsWith(".usmba.ac.ma"))) {
          throw new Error("La source du professeur doit être une page officielle USMBA (usmba.ac.ma).");
        }
        parsedUrls.push(parsed.href);
      } catch (cause) {
        setError(cause.message || "Un lien n’est pas valide.");
        return;
      }
    }
    updateState({ professors: [{ id: crypto.randomUUID(), name: professorName, course: course.trim(), subjectId, source: parsedUrls[0] || "", styles, resources: parsedUrls[1] ? [parsedUrls[1]] : [], addedAt: Date.now() }, ...professors] });
    setName("");
    setCourse("");
    setSourceUrl("");
    setResourceUrl("");
    setStyles([]);
    setError("");
  }
  function addNotice(event) {
    event.preventDefault();
    const title = noticeTitle.trim();
    let url = "";
    try {
      const parsed = new URL(noticeUrl.trim());
      if (parsed.protocol !== "https:" || !(parsed.hostname === "usmba.ac.ma" || parsed.hostname.endsWith(".usmba.ac.ma"))) {
        throw new Error("Les avis doivent pointer vers une page officielle HTTPS de l’USMBA.");
      }
      url = parsed.href;
    } catch (cause) {
      setNoticeError(cause.message || "Ajoute un lien officiel USMBA valide.");
      return;
    }
    if (!title) {
      setNoticeError("Ajoute le titre de l’avis.");
      return;
    }
    updateState({ professorNotices: [{ id: crypto.randomUUID(), title, url, subjectId, addedAt: Date.now() }, ...notices] });
    setNoticeTitle("");
    setNoticeUrl("");
    setNoticeError("");
  }
  function addProfessorResource(professor) {
    const rawUrl = resourceInputs[professor.id]?.trim();
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:") throw new Error("Utilise un lien HTTPS.");
      const resources = [...(professor.resources || []), parsed.href];
      updateState({ professors: professors.map((item) => item.id === professor.id ? { ...item, resources } : item) });
      setResourceInputs({ ...resourceInputs, [professor.id]: "" });
      setError("");
    } catch (cause) {
      setError(cause.message || "Ce lien n’est pas valide.");
    }
  }

  return <section className="card mt-4">
    <h2 className="text-xl font-black">🔎 Prof Intel & avis — USMBA Fès</h2>
    <p className="small hint mt-1">Les recherches ouvrent le Web. Les profils, retours d’étudiants et liens que tu ajoutes restent locaux; ce n’est pas un annuaire officiel vérifié. N’ajoute pas d’informations privées ou sensibles.</p>
    <label className="mt-3 block font-bold" htmlFor="professor-search">Chercher un nom ou une matière</label>
    <input id="professor-search" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, comptabilité, économie…" />
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <a className="btn btnPrimary text-center no-underline" href={`https://www.google.com/search?q=${officialQuery}`} target="_blank" rel="noreferrer">Chercher profs & avis FEG sur USMBA</a>
      <a className="btn text-center no-underline" href={`https://www.google.com/search?q=${onlineQuery}`} target="_blank" rel="noreferrer">Chercher sur le Web</a>
    </div>
    <form className="mt-4 grid gap-2" onSubmit={addProfessor}>
      <h3 className="font-bold">Ajouter un profil local</h3>
      <label className="small hint" htmlFor="professor-name">Nom du professeur</label>
      <input id="professor-name" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nom complet" />
      <label className="small hint" htmlFor="professor-course">Cours / matière (facultatif)</label>
      <input id="professor-course" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={course} onChange={(event) => setCourse(event.target.value)} placeholder="Ex. Comptabilité générale" />
      <label className="small hint" htmlFor="professor-subject">Module</label>
      <select id="professor-subject" className="w-full rounded-xl border border-white/10 bg-card p-3" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
      <span className="small hint">Style constaté (facultatif)</span>
      <div className="flex flex-wrap gap-3">{QUIZ_TYPES.map((type) => <label className="small flex items-center gap-1" key={type}><input type="checkbox" checked={styles.includes(type)} onChange={(event) => setStyles(event.target.checked ? [...styles, type] : styles.filter((item) => item !== type))} />{type}</label>)}</div>
      <label className="small hint" htmlFor="professor-source">Lien officiel USMBA (facultatif)</label>
      <input id="professor-source" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://…usmba.ac.ma/…" />
      <label className="small hint" htmlFor="professor-resource">Lien de TD/PDF/vidéo (facultatif; ajoute les autres après)</label>
      <input id="professor-resource" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={resourceUrl} onChange={(event) => setResourceUrl(event.target.value)} placeholder="Lien HTTPS vers une ressource" />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <button className="btn btnOk" disabled={!name.trim()}>Ajouter le professeur</button>
    </form>
    <div className="mt-3 grid gap-2">
      {matchingProfessors.map((professor) => <article className="card flex items-start justify-between gap-3" key={professor.id}>
        <div className="min-w-0 flex-1"><strong>{professor.name}</strong>{professor.course && <p className="small hint mt-1">{professor.course}</p>}<p className="small hint mt-1">{subjects.find((subject) => subject.id === professor.subjectId)?.name || "Module non précisé"}{professor.styles?.length ? ` · ${professor.styles.join(", ")}` : ""}</p>{professor.source && <a className="small hint mt-1 block underline" href={professor.source} target="_blank" rel="noreferrer">Source officielle</a>}{(professor.resources || []).map((resource, index) => <a className="small hint mt-1 block truncate underline" href={resource} target="_blank" rel="noreferrer" key={`${resource}-${index}`}>Ouvrir ressource #{index + 1}</a>)}
          <div className="mt-2 flex gap-2"><input className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 p-2 text-sm" type="url" aria-label={`Ajouter un lien pour ${professor.name}`} placeholder="Ajouter un lien TD/PDF/vidéo HTTPS" value={resourceInputs[professor.id] || ""} onChange={(event) => setResourceInputs({ ...resourceInputs, [professor.id]: event.target.value })} /><button className="btn btnOk w-auto px-3 py-1" type="button" onClick={() => addProfessorResource(professor)}>+</button></div>
        </div>
        <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer ${professor.name}`} onClick={() => updateState({ professors: professors.filter((item) => item.id !== professor.id) })}>Supprimer</button>
      </article>)}
      {query.trim() && matchingProfessors.length === 0 && <p className="small hint">Aucune entrée correspondante dans ton annuaire privé.</p>}
    </div>
    <form className="mt-5 grid gap-2 border-t border-white/10 pt-4" onSubmit={addNotice}>
      <h3 className="font-bold">Suivre un avis officiel FEG</h3>
      <p className="small hint">Le suivi est manuel; l’app ne vérifie pas automatiquement les nouvelles publications.</p>
      <a className="hint underline" href={`https://www.google.com/search?q=${encodeURIComponent("site:usmba.ac.ma FEG Fès avis")}`} target="_blank" rel="noreferrer">Rechercher les avis FEG sur le site USMBA</a>
      <label className="small hint" htmlFor="notice-title">Titre de l’avis</label>
      <input id="notice-title" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={noticeTitle} onChange={(event) => setNoticeTitle(event.target.value)} placeholder="Ex. Changement de salle du TD" />
      <label className="small hint" htmlFor="notice-url">URL officielle USMBA</label>
      <input id="notice-url" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={noticeUrl} onChange={(event) => setNoticeUrl(event.target.value)} placeholder="Lien HTTPS d’un avis FEG" />
      {noticeError && <p className="text-sm text-danger" role="alert">{noticeError}</p>}
      <button className="btn btnPrimary" disabled={!noticeTitle.trim() || !noticeUrl.trim()}>Enregistrer l’avis</button>
    </form>
    {notices.map((notice) => <article className="card mt-2 flex items-center justify-between gap-3" key={notice.id}>
      <div><a className="font-bold underline" href={notice.url} target="_blank" rel="noreferrer">{notice.title}</a><p className="small hint mt-1">{subjects.find((subject) => subject.id === notice.subjectId)?.name || "Avis FEG"} · Ajouté le {new Date(notice.addedAt).toLocaleDateString("fr-FR")}</p></div>
      <button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer l’avis ${notice.title}`} onClick={() => updateState({ professorNotices: notices.filter((item) => item.id !== notice.id) })}>×</button>
    </article>)}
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

function SubjectWorkspace({ subject, onBack }) {
  const subjectData = useStore((store) => store.state.subjectWork?.[subject.id] || EMPTY_SUBJECT_DATA);
  const [tdTitle, setTdTitle] = useState("");
  const [tdPrompt, setTdPrompt] = useState("");
  const [tdMethod, setTdMethod] = useState("");
  const [year, setYear] = useState("");
  const [examFormat, setExamFormat] = useState(QUIZ_TYPES[0]);
  const [examNotes, setExamNotes] = useState("");
  const [examSource, setExamSource] = useState("");
  const [questionPrompt, setQuestionPrompt] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctOption, setCorrectOption] = useState("0");
  const [reviewNote, setReviewNote] = useState("");
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [shareUrl, setShareUrl] = useState("");
  const [notice, setNotice] = useState("");
  const questionCount = subjectData.questions.length;

  function updateSubjectData(change) {
    useStore.setState((store) => ({
      state: {
        ...store.state,
        subjectWork: {
          ...store.state.subjectWork,
          [subject.id]: { tds: [], patterns: [], questions: [], ...store.state.subjectWork?.[subject.id], ...change },
        },
      },
    }));
    useStore.getState().persist();
  }

  function renameSubject(event) {
    const name = event.target.value.trim();
    if (!name) return;
    useStore.setState((store) => ({ state: { ...store.state, subjects: store.state.subjects.map((item) => item.id === subject.id ? { ...item, name } : item) } }));
    useStore.getState().persist();
  }

  function addTd(event) {
    event.preventDefault();
    if (!tdTitle.trim() || !tdPrompt.trim()) return;
    updateSubjectData({ tds: [{ id: crypto.randomUUID(), title: tdTitle.trim(), prompt: tdPrompt.trim(), method: tdMethod.trim() }, ...subjectData.tds] });
    setTdTitle("");
    setTdPrompt("");
    setTdMethod("");
  }

  function addPattern(event) {
    event.preventDefault();
    let source = "";
    if (examSource.trim()) {
      try {
        const parsed = new URL(examSource.trim());
        if (parsed.protocol !== "https:") throw new Error("Utilise un lien HTTPS.");
        source = parsed.href;
      } catch (cause) {
        setNotice(cause.message || "Lien d’annale invalide.");
        return;
      }
    }
    updateSubjectData({ patterns: [{ id: crypto.randomUUID(), year: year.trim(), format: examFormat, notes: examNotes.trim(), source }, ...subjectData.patterns] });
    setYear("");
    setExamNotes("");
    setExamSource("");
    setNotice("");
  }

  function addQuestion(event) {
    event.preventDefault();
    if (!questionPrompt.trim() || options.some((option) => !option.trim()) || !reviewNote.trim()) return;
    updateSubjectData({
      questions: [...subjectData.questions, {
        id: crypto.randomUUID(),
        prompt: questionPrompt.trim(),
        choices: options.map((option) => option.trim()),
        answer: Number(correctOption),
        reviewNote: reviewNote.trim(),
      }],
    });
    setQuestionPrompt("");
    setOptions(["", "", "", ""]);
    setCorrectOption("0");
    setReviewNote("");
    setResult(null);
  }

  function submitColdQuiz(event) {
    event.preventDefault();
    if (Object.keys(answers).length !== questionCount) return;
    const reviewed = subjectData.questions.map((question) => ({ question, answer: Number(answers[question.id]), correct: Number(answers[question.id]) === question.answer }));
    const correct = reviewed.filter((item) => item.correct).length;
    setResult({ correct, total: reviewed.length, reviewed });
    useStore.setState((store) => ({ state: { ...store.state, quizScores: { ...store.state.quizScores, [subject.id]: { correct, total: reviewed.length, at: Date.now() } } } }));
    useStore.getState().persist();
  }

  async function shareQuiz() {
    try {
      const payload = { version: 1, subject: subject.name, questions: subjectData.questions };
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let binary = "";
      bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      const encoded = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      const url = `${location.origin}${location.pathname}#shared-quiz=${encoded}`;
      if (url.length > 12000) {
        setNotice("Ce quiz est trop volumineux pour un lien partageable. Exporte plutôt une sauvegarde JSON.");
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareUrl(url);
      setNotice("Lien copié. Il contient les questions et leurs notes de correction; toute personne ayant le lien pourra les lire.");
    } catch (cause) {
      console.error("Impossible de créer ou copier le lien du quiz.", cause);
      setNotice("Impossible de copier le lien. Vérifie les autorisations du presse-papiers de ton navigateur.");
    }
  }

  const savedScore = useStore((store) => store.state.quizScores?.[subject.id]);
  return <main className="mx-auto max-w-3xl p-4">
    <TopBar title={subject.name} onBack={onBack} />
    <section className="card">
      <label className="block font-bold" htmlFor={`subject-name-${subject.id}`}>Nom personnalisable du module</label>
      <input id={`subject-name-${subject.id}`} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3" key={subject.id} defaultValue={subject.name} maxLength={70} onBlur={renameSubject} />
      <p className="small hint mt-2">Sept emplacements modifiables : remplace-les par l’intitulé actuel de ton parcours. Pas de faux cours préremplis.</p>
    </section>
    <section className="card mt-3">
      <h2 className="text-xl font-black">📝 Quiz à froid</h2>
      <p className="small hint mt-1">Teste-toi avant de réviser. En cas d’erreur, la correction affiche directement la bonne réponse et la note/formule à revoir.</p>
      {questionCount === 0 ? <p className="hint mt-3">Crée quelques questions de ton cours plus bas; elles seront disponibles ici sans verrou de copie.</p> :
        <form className="mt-3 grid gap-3" onSubmit={submitColdQuiz}>
          {subjectData.questions.map((question) => <fieldset className="card p-3" key={question.id}>
            <legend className="font-bold">{question.prompt}</legend>
            {question.choices.map((choice, index) => <label className="mt-2 flex gap-2" key={`${question.id}-${index}`}><input type="radio" name={question.id} required disabled={!!result} checked={answers[question.id] === String(index)} onChange={() => setAnswers({ ...answers, [question.id]: String(index) })} /><span className="hint">{choice}</span></label>)}
          </fieldset>)}
          <button className="btn btnPrimary" disabled={Object.keys(answers).length !== questionCount}>Soumettre le quiz à froid</button>
        </form>}
      {result && <div className="mt-3">
        <p className="font-bold">Résultat : {result.correct}/{result.total} ({Math.round(result.correct / result.total * 100)}%)</p>
        {result.reviewed.filter((item) => !item.correct).map(({ question }) => <article className="card mt-2 border-danger/40" key={question.id}>
          <p className="font-bold">À revoir : {question.prompt}</p>
          <p className="small hint mt-1">Bonne réponse : {question.choices[question.answer]}</p>
          <p className="mt-2 whitespace-pre-wrap">{question.reviewNote}</p>
        </article>)}
        {result.correct === result.total && <p className="mt-2 text-ok">Tout bon — bien joué.</p>}
        <button className="btn mt-3" onClick={() => { setAnswers({}); setResult(null); }}>Refaire le quiz à froid</button>
      </div>}
      {savedScore && <p className="small hint mt-2">Dernier score : {savedScore.correct}/{savedScore.total}</p>}
      {questionCount > 0 && <button className="btn btnOk mt-3" onClick={shareQuiz}>Copier un lien de partage du quiz</button>}
      {shareUrl && <input className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 small" aria-label="Lien de quiz partageable" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />}
      {notice && <p className="mt-2 text-sm text-primary" role="status">{notice}</p>}
    </section>
    <section className="card mt-3">
      <h2 className="text-xl font-black">➕ Construire ta banque de quiz</h2>
      <p className="small hint mt-1">Écris les questions à partir de tes cours réels. Chaque question garde sa réponse et la formule/explication à revoir en cas d’erreur.</p>
      <form className="mt-3 grid gap-2" onSubmit={addQuestion}>
        <label className="small hint" htmlFor="question-prompt">Question</label>
        <textarea id="question-prompt" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={2} maxLength={2000} value={questionPrompt} onChange={(event) => setQuestionPrompt(event.target.value)} placeholder="Écris une question de QCM…" />
        {options.map((option, index) => <label className="small hint" htmlFor={`question-option-${index}`} key={index}>
          Choix {index + 1}{index === Number(correctOption) ? " · bonne réponse" : ""}
          <input id={`question-option-${index}`} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3" maxLength={1000} value={option} onChange={(event) => setOptions(options.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Réponse ${index + 1}`} />
        </label>)}
        <label className="small hint" htmlFor="correct-option">Quelle réponse est correcte ?</label>
        <select id="correct-option" className="w-full rounded-xl border border-white/10 bg-card p-3" value={correctOption} onChange={(event) => setCorrectOption(event.target.value)}>{options.map((option, index) => <option value={index} key={index}>Choix {index + 1}{option.trim() ? ` : ${option.slice(0, 60)}` : ""}</option>)}</select>
        <label className="small hint" htmlFor="question-review">Note exacte à revoir si réponse fausse</label>
        <textarea id="question-review" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={3} maxLength={5000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Formule, référence de page, raisonnement ou extrait de cours…" />
        <button className="btn btnOk" disabled={!questionPrompt.trim() || options.some((option) => !option.trim()) || !reviewNote.trim()}>Ajouter à la banque de quiz</button>
      </form>
      <div className="mt-3 grid gap-2">{subjectData.questions.map((question) => <article className="card" key={question.id}>
        <div className="flex items-start justify-between gap-3"><strong>{question.prompt}</strong><button className="btn btnDanger w-auto px-3 py-1" aria-label="Supprimer cette question" onClick={() => updateSubjectData({ questions: subjectData.questions.filter((item) => item.id !== question.id) })}>×</button></div>
        <p className="small hint mt-1">{question.choices.length} choix · note de correction enregistrée</p>
      </article>)}</div>
    </section>
    <section className="card mt-3">
      <h2 className="text-xl font-black">📚 Modèle de TD</h2>
      <p className="small hint mt-1">Sauvegarde l’énoncé, la méthode et les notes de correction d’un exercice.</p>
      <form className="mt-3 grid gap-2" onSubmit={addTd}>
        <label className="small hint" htmlFor="td-title">Titre / notion</label>
        <input id="td-title" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={tdTitle} onChange={(event) => setTdTitle(event.target.value)} placeholder="Ex. Seuil de rentabilité" />
        <label className="small hint" htmlFor="td-prompt">Énoncé de l’exercice</label>
        <textarea id="td-prompt" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={3} value={tdPrompt} onChange={(event) => setTdPrompt(event.target.value)} placeholder="Données, question posée, unités…" />
        <label className="small hint" htmlFor="td-method">Démarche, formule ou correction (facultatif)</label>
        <textarea id="td-method" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={2} value={tdMethod} onChange={(event) => setTdMethod(event.target.value)} placeholder="Formule à appliquer, étapes, piège…" />
        <button className="btn btnPrimary" disabled={!tdTitle.trim() || !tdPrompt.trim()}>Enregistrer le TD</button>
      </form>
      <div className="mt-3 grid gap-2">{subjectData.tds.map((td) => <article className="card" key={td.id}>
        <div className="flex justify-between gap-3"><strong>{td.title}</strong><button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer le TD ${td.title}`} onClick={() => updateSubjectData({ tds: subjectData.tds.filter((item) => item.id !== td.id) })}>×</button></div>
        <p className="mt-2 whitespace-pre-wrap hint">{td.prompt}</p>{td.method && <details className="mt-2"><summary className="cursor-pointer font-bold">Voir méthode / correction</summary><p className="mt-2 whitespace-pre-wrap hint">{td.method}</p></details>}
      </article>)}</div>
    </section>
    <section className="card mt-3">
      <h2 className="text-xl font-black">📊 Annales & patterns d’examen</h2>
      <p className="small hint mt-1">Note ce que tu observes dans les sujets passés; cela ne garantit pas le format du prochain examen.</p>
      <form className="mt-3 grid gap-2" onSubmit={addPattern}>
        <label className="small hint" htmlFor="exam-year">Année / session (facultatif)</label>
        <input id="exam-year" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" value={year} onChange={(event) => setYear(event.target.value)} placeholder="2025, session normale…" maxLength={40} />
        <label className="small hint" htmlFor="exam-format">Format observé</label>
        <select id="exam-format" className="w-full rounded-xl border border-white/10 bg-card p-3" value={examFormat} onChange={(event) => setExamFormat(event.target.value)}>{QUIZ_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
        <label className="small hint" htmlFor="exam-observation">Répartition, notions et observations</label>
        <textarea id="exam-observation" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" rows={3} value={examNotes} onChange={(event) => setExamNotes(event.target.value)} placeholder="Ex. 2 exercices de calcul, barème, chapitres…" />
        <label className="small hint" htmlFor="exam-source">Lien de l’annale / source (facultatif)</label>
        <input id="exam-source" className="w-full rounded-xl border border-white/10 bg-black/20 p-3" type="url" value={examSource} onChange={(event) => setExamSource(event.target.value)} placeholder="Lien HTTPS" />
        {notice && <p className="text-sm text-danger" role="alert">{notice}</p>}
        <button className="btn btnPrimary">Ajouter ce pattern</button>
      </form>
      <div className="mt-3 grid gap-2">{subjectData.patterns.map((pattern) => <article className="card" key={pattern.id}>
        <div className="flex justify-between gap-3"><strong>{pattern.format}{pattern.year ? ` · ${pattern.year}` : ""}</strong><button className="btn btnDanger w-auto px-3 py-1" aria-label={`Supprimer le pattern ${pattern.year || pattern.format}`} onClick={() => updateSubjectData({ patterns: subjectData.patterns.filter((item) => item.id !== pattern.id) })}>×</button></div>
        {pattern.notes && <p className="mt-2 whitespace-pre-wrap hint">{pattern.notes}</p>}{pattern.source && <a className="mt-2 block underline hint" href={pattern.source} target="_blank" rel="noreferrer">Ouvrir l’annale</a>}
      </article>)}</div>
    </section>
    <MediaPanel moduleName={subject.name} />
    <button className="btn mt-4" onClick={onBack}>← Retour aux modules</button>
  </main>;
}

function decodeSharedQuiz(hash) {
  if (!hash.startsWith("#shared-quiz=")) return null;
  try {
    const encoded = hash.slice("#shared-quiz=".length).replaceAll("-", "+").replaceAll("_", "/");
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (payload.version !== 1 || typeof payload.subject !== "string" || !Array.isArray(payload.questions) || payload.questions.length > 100) return null;
    const validQuestions = payload.questions.every((question) =>
      typeof question.prompt === "string" && question.prompt.length <= 2000 &&
      Array.isArray(question.choices) && question.choices.length === 4 &&
      question.choices.every((choice) => typeof choice === "string" && choice.length <= 1000) &&
      Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4 &&
      typeof question.reviewNote === "string" && question.reviewNote.length <= 5000);
    return validQuestions && payload.questions.length ? payload : null;
  } catch {
    return null;
  }
}

function SharedQuiz({ quiz }) {
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  function submit(event) {
    event.preventDefault();
    const reviewed = quiz.questions.map((question, index) => ({ question, answer: Number(answers[index]), correct: Number(answers[index]) === question.answer }));
    setResult({ reviewed, correct: reviewed.filter((item) => item.correct).length });
  }
  return <main className="mx-auto max-w-3xl p-4">
    <header className="card"><h1 className="text-2xl font-black">Quiz partagé · {quiz.subject}</h1><p className="small hint mt-1">Quiz à froid — l’auteur a inclus les notes de correction dans le lien.</p></header>
    <form className="mt-3 grid gap-3" onSubmit={submit}>
      {quiz.questions.map((question, index) => <fieldset className="card" key={index}><legend className="font-bold">{question.prompt}</legend>
        {question.choices.map((choice, choiceIndex) => <label className="mt-2 flex gap-2" key={choiceIndex}><input type="radio" name={`shared-${index}`} required checked={answers[index] === String(choiceIndex)} onChange={() => setAnswers({ ...answers, [index]: String(choiceIndex) })} /><span className="hint">{choice}</span></label>)}
      </fieldset>)}
      {!result && <button className="btn btnPrimary">Soumettre mes réponses</button>}
    </form>
    {result && <section className="card mt-3"><h2 className="font-bold">Résultat : {result.correct}/{result.reviewed.length}</h2>
      {result.reviewed.filter((item) => !item.correct).map(({ question }) => <article className="card mt-2" key={question.prompt}><p className="font-bold">À revoir : {question.prompt}</p><p className="small hint mt-1">Bonne réponse : {question.choices[question.answer]}</p><p className="mt-2 whitespace-pre-wrap">{question.reviewNote}</p></article>)}
    </section>}
  </main>;
}

function BackupTools() {
  const subjects = useStore((store) => store.state.subjects);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function exportBackup() {
    setBusy(true);
    try {
      const pdfs = await useStore.getState().listPdfs();
      const backup = { format: "s1-survival-mode-backup", version: 1, exportedAt: new Date().toISOString(), state: useStore.getState().state, pdfs };
      const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `s1-survival-mode-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage("Sauvegarde JSON téléchargée. Elle contient aussi les PDF indexés; conserve-la dans un endroit privé.");
    } catch (cause) {
      console.error("Impossible d’exporter la sauvegarde.", cause);
      setMessage("Export impossible : vérifie que le stockage local est disponible.");
    } finally {
      setBusy(false);
    }
  }

  async function importBackup(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error("La sauvegarde doit faire 50 Mo maximum.");
      const backup = JSON.parse(await file.text());
      if (backup.format !== "s1-survival-mode-backup" || backup.version !== 1 || !backup.state || typeof backup.state !== "object" || !Array.isArray(backup.pdfs)) {
        throw new Error("Ce fichier n’est pas une sauvegarde S1 Survival Mode reconnue.");
      }
      if (backup.pdfs.length > 100 || backup.pdfs.some((pdf) => typeof pdf.id !== "string" || typeof pdf.name !== "string" || !Array.isArray(pdf.pages) || pdf.pages.length > 500 || pdf.pages.some((page) => typeof page.text !== "string" || typeof page.number !== "number"))) {
        throw new Error("La sauvegarde contient des PDF ou des pages invalides.");
      }
      const current = useStore.getState().state;
      const incoming = backup.state;
      const mergeById = (incomingItems, currentItems) => {
        const map = new Map((incomingItems || []).filter((item) => item && typeof item.id === "string").map((item) => [item.id, item]));
        (currentItems || []).forEach((item) => { if (item?.id) map.set(item.id, item); });
        return [...map.values()];
      };
      const mergeCollectionsByKey = (incomingRecord, currentRecord, collectionKeys) => {
        const mergedRecord = { ...(incomingRecord || {}) };
        Object.keys(currentRecord || {}).forEach((key) => {
          mergedRecord[key] = { ...(mergedRecord[key] || {}), ...currentRecord[key] };
          collectionKeys.forEach((collectionKey) => {
            if (Array.isArray(incomingRecord?.[key]?.[collectionKey]) || Array.isArray(currentRecord?.[key]?.[collectionKey])) {
              mergedRecord[key][collectionKey] = mergeById(incomingRecord?.[key]?.[collectionKey], currentRecord?.[key]?.[collectionKey]);
            }
          });
        });
        return mergedRecord;
      };
      const subjectsById = new Map((incoming.subjects || DEFAULT_SUBJECTS).filter((item) => item?.id && item?.name).map((item) => [item.id, item]));
      (current.subjects || DEFAULT_SUBJECTS).forEach((item) => subjectsById.set(item.id, item));
      const merged = {
        ...incoming,
        ...current,
        subjects: [...subjectsById.values()],
        studyTasks: mergeById(incoming.studyTasks, current.studyTasks),
        professors: mergeById(incoming.professors, current.professors),
        professorNotices: mergeById(incoming.professorNotices, current.professorNotices),
        errors: mergeById(incoming.errors, current.errors).slice(-500),
        subjectWork: mergeCollectionsByKey(incoming.subjectWork, current.subjectWork, ["tds", "patterns", "questions"]),
        mediaByModule: mergeCollectionsByKey(incoming.mediaByModule, current.mediaByModule, ["summaries", "links", "assets"]),
        quizScores: { ...incoming.quizScores, ...current.quizScores },
      };
      useStore.setState({ state: merged });
      await useStore.getState().persist();
      const existing = await useStore.getState().listPdfs();
      const pdfMap = new Map(backup.pdfs.map((pdf) => [pdf.id, pdf]));
      existing.forEach((pdf) => pdfMap.set(pdf.id, pdf));
      for (const pdf of pdfMap.values()) await useStore.getState().savePdf(pdf);
      setMessage("Sauvegarde importée et fusionnée. Les données déjà présentes ont été conservées.");
      window.location.reload();
    } catch (cause) {
      console.error("Impossible d’importer la sauvegarde.", cause);
      setMessage(cause.message || "Import impossible : fichier invalide ou espace local insuffisant.");
    } finally {
      setBusy(false);
      input.value = "";
    }
  }

  function addSubject() {
    const id = crypto.randomUUID();
    useStore.setState((store) => ({ state: { ...store.state, subjects: [...store.state.subjects, { id, name: `Module ${store.state.subjects.length + 1}` }] } }));
    useStore.getState().persist();
  }

  return <section className="card mt-4">
    <h2 className="text-xl font-black">🧳 Sauvegarde & modules</h2>
    <p className="small hint mt-1">Exporte tes données locales en JSON pour les transférer vers un autre appareil. L’import fusionne la sauvegarde sans effacer les données déjà présentes.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <button className="btn btnPrimary" disabled={busy} onClick={exportBackup}>Exporter ma sauvegarde JSON</button>
      <label className={`btn text-center ${busy ? "opacity-50" : ""}`}>Importer et fusionner JSON
        <input className="sr-only" type="file" accept="application/json,.json" disabled={busy} onChange={importBackup} />
      </label>
    </div>
    {message && <p className="mt-2 text-sm text-primary" role="status">{message}</p>}
    <button className="btn mt-3" onClick={addSubject}>Ajouter un module</button>
    <p className="small hint mt-2">{subjects.length} modules configurables. Modifie leurs noms en ouvrant chaque carte.</p>
  </section>;
}

export function App() {
  const hydrated = useStore((store) => store.hydrated);
  const storageError = useStore((store) => store.storageError);
  const subjects = useStore((store) => store.state.subjects || DEFAULT_SUBJECTS);
  const hydrate = useStore((store) => store.hydrate);
  const [selected, setSelected] = useState(null);
  const sharedQuiz = useMemo(() => decodeSharedQuiz(window.location.hash), []);
  useEffect(() => { hydrate(); }, [hydrate]);
  useEffect(() => {
    if (hydrated && !useStore.getState().state.subjects?.length) {
      useStore.setState((store) => ({ state: { ...store.state, subjects: DEFAULT_SUBJECTS } }));
      useStore.getState().persist();
    }
  }, [hydrated]);
  if (sharedQuiz) return <SharedQuiz quiz={sharedQuiz} />;
  if (!hydrated) return <main className="mx-auto max-w-3xl p-4"><div className="card" role="status">Chargement…</div></main>;
  const storageNotice = storageError && <div className="card mb-3 border-danger text-sm text-danger" role="alert">{storageError}</div>;
  if (selected) {
    const subject = subjects.find((item) => item.id === selected.id) || selected;
    return <>{storageNotice}<SubjectWorkspace key={subject.id} subject={subject} onBack={() => setSelected(null)} /></>;
  }
  return <main className="mx-auto max-w-3xl p-4">
    {storageNotice}
    <header className="card mb-4"><h1 className="text-2xl font-black">S1 Survival Mode</h1><p className="hint mt-1">Tes vrais cours et tes révisions, organisés selon ton programme.</p></header>
    <p className="small hint mb-3">Sept modules personnalisables en attendant de confirmer la maquette USMBA FEG actuelle. Aucun faux cours n’est prérempli; tes données restent sur ton appareil.</p>
    <StudyPlanner />
    <BackupTools />
    <PdfLibrary />
    <ProfessorSearch />
    <section className="mt-4"><h2 className="mb-3 text-xl font-black">Mes modules</h2><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {subjects.map((subject) => {
        const data = useStore.getState().state.subjectWork?.[subject.id] || { tds: [], patterns: [], questions: [] };
        const score = useStore.getState().state.quizScores?.[subject.id];
        return <button key={subject.id} className="card text-left transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setSelected(subject)}>
          <div className="text-lg font-black">{subject.name}</div>
          <div className="small hint mt-1">{data.tds.length} TD · {data.patterns.length} patterns · {data.questions.length} questions{score ? ` · dernier quiz ${Math.round(score.correct / score.total * 100)}%` : ""}</div>
          <div className="small hint mt-1">Configurer, faire un quiz à froid et préparer les annales →</div>
        </button>;
      })}
    </div></section>
  </main>;
}
