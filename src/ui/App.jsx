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
let persistQueue = Promise.resolve();

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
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

const useStore = create((set, get) => ({
  hydrated: false,
  storageError: null,
  state: {
    demoLoaded: false,
    progress: {},
    errors: [],
    mediaByModule: {},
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
    <header className="card mb-4"><h1 className="text-2xl font-black">S1 Survival Mode</h1><p className="hint mt-1">UI fonctionnelle + médiathèque. Démo sans PDF/OCR pour l’instant.</p></header>
    <p className="small hint mb-3">Les cours intégrés sont des exemples de démonstration, pas des extraits de tes supports. Tes notes et ta progression sont enregistrées dans ce navigateur.</p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{MODULES.map((moduleName) => {
      const total = BLOCKS_BY_MODULE[moduleName]?.length || 0;
      const done = progressByModule[moduleName]?.validatedBlocks?.length || 0;
      return <button key={moduleName} className="card text-left transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setSelected(moduleName)}>
      <div className="text-lg font-black">{moduleName}</div><div className="small hint mt-1">{done}/{total} blocs validés · Ouvrir le cours</div>
    </button>;
    })}</div>
  </main>;
}
