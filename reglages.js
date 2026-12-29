// Réglages de l'application : valeurs d'origine, vérification, stockage dans le navigateur.
// Aucune donnée patient n'est enregistrée ici.
const CLE_REGLAGES = 'calculateur-dietetique-reglages';

// imcRef : IMC au-delà duquel on retient le poids ajusté.
// seuil : IMC sous lequel l'étiquette « Dénutrition » s'affiche.
// Produits : composition pour `ref` ml.
const REGLAGES_ORIGINE = {
    version: 1,
    onglets: [
        { id: 'geriatrie', nom: 'Gériatrie', imcRef: 25, seuil: 18.5, etats: [{ nom: 'Standard', kcal: [25, 30, 40], prot: [1, 1.2, 1.5] }] },
        { id: 'adulte', nom: 'Adulte', imcRef: 27, seuil: 18.5, etats: [
            { nom: 'Non dénutri', kcal: [25, 30], prot: [1, 1.2] },
            { nom: 'Dénutri', kcal: [30, 35], prot: [1.2, 1.5] }
        ] },
        { id: 'reanimation', nom: 'Réanimation', imcRef: 27, seuil: 18.5, etats: [{ nom: 'Standard', kcal: [20, 25], prot: [1.2, 1.5] }] }
    ],
    produits: [
        { id: 'nutrison', nom: 'Nutrison', ref: 500, kcal: 500, prot: 20, lip: 19.5, glu: 62 },
        { id: 'nutrison-energy', nom: 'Nutrison Energy', ref: 1000, kcal: 1500, prot: 60, lip: 58, glu: 185 },
        { id: 'nutrison-energy-mf', nom: 'Nutrison Energy Multi Fibre', ref: 500, kcal: 765, prot: 30, lip: 29, glu: 92 },
        { id: 'nutrison-protein-energy-mf', nom: 'Nutrison Protein+ Energy Multi Fibre', ref: 500, kcal: 765, prot: 37.5, lip: 29, glu: 84.5 },
        { id: 'nutrison-concentrated-mf', nom: 'Nutrison Concentrated Multi Fibre 2.0', ref: 500, kcal: 1000, prot: 37.5, lip: 48.5, glu: 100.5 },
        { id: 'sondalis-hp', nom: 'Sondalis HP 2 kcal', ref: 500, kcal: 1000, prot: 50, lip: 42.5, glu: 105 },
        // Lipides et glucides selon la fiche Nestlé (5,9 et 18,3 g/100 ml) : le document papier
        // indique par erreur 53,1 et 73,2, qui sont des kcal/100 ml.
        { id: 'sondalis-t-energy', nom: 'Sondalis T Energy', ref: 500, kcal: 775, prot: 30, lip: 29.5, glu: 91.5 }
    ]
};

const nouvelId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Accepte « 1,2 » comme « 1.2 ». Renvoie null si ce n'est pas un nombre positif ou nul.
function lireNombre(v) {
    const s = String(v ?? '').trim().replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

// Contrôle et nettoie des réglages (saisis ou importés).
// Renvoie { reglages } si tout est valide, sinon { erreur, liste, index }.
function verifierReglages(brut) {
    let position = {};
    const refuser = message => { throw { message, ...position }; };
    const nombre = (v, min, max, libelle) => {
        const n = lireNombre(v);
        if (n === null || n < min || n > max) refuser(`${libelle} doit être un nombre entre ${min} et ${max}.`);
        return n;
    };
    const texte = (v, libelle) => {
        const s = typeof v === 'string' ? v.trim() : '';
        if (!s) refuser(`${libelle} est vide.`);
        return s.slice(0, 60);
    };
    const sansDoublon = (elements, liste, libelle) => {
        const vus = new Set();
        elements.forEach((e, index) => {
            position = { liste, index };
            if (vus.has(e.nom.toLowerCase())) refuser(`${libelle} « ${e.nom} » existe en double.`);
            vus.add(e.nom.toLowerCase());
        });
    };

    try {
        if (!brut || !Array.isArray(brut.onglets) || !Array.isArray(brut.produits)) refuser('Ce fichier ne contient pas de réglages.');
        if (!brut.onglets.length || !brut.produits.length) refuser('Il faut au moins un onglet et un produit.');
        const ids = new Set(['enterale', 'parametres']);
        const identifiant = id => {
            const ok = typeof id === 'string' && /^[\w-]{1,60}$/.test(id) && !ids.has(id) ? id : nouvelId();
            ids.add(ok);
            return ok;
        };

        const onglets = brut.onglets.map((o, index) => {
            position = { liste: 'onglets', index };
            const nom = texte(o?.nom, 'Le nom de l’onglet');
            if (!Array.isArray(o.etats) || !o.etats.length) refuser(`« ${nom} » n’a pas de besoins journaliers.`);
            const valeurs = (liste, max, libelle) => {
                const n = (Array.isArray(liste) ? liste : []).filter(v => String(v ?? '').trim() !== '')
                    .map(v => nombre(v, 0.1, max, `« ${nom} » : ${libelle}`));
                if (!n.length) refuser(`« ${nom} » : ${libelle} n’est pas remplie.`);
                return [...new Set(n)].sort((a, b) => a - b);
            };
            const etats = o.etats.map(e => ({
                nom: o.etats.length > 1 ? texte(e?.nom, `« ${nom} » : le nom d’un état`) : (String(e?.nom ?? '').trim().slice(0, 60) || 'Standard'),
                kcal: valeurs(e?.kcal, 100, 'l’énergie'),
                prot: valeurs(e?.prot, 10, 'la quantité de protéines')
            }));
            return {
                id: identifiant(o.id), nom,
                imcRef: nombre(o.imcRef, 15, 60, `« ${nom} » : l’IMC du poids ajusté`),
                seuil: nombre(o.seuil, 10, 25, `« ${nom} » : le seuil de dénutrition`),
                etats
            };
        });
        sansDoublon(onglets, 'onglets', 'L’onglet');

        const produits = brut.produits.map((p, index) => {
            position = { liste: 'produits', index };
            const nom = texte(p?.nom, 'Le nom du produit');
            return {
                id: identifiant(p.id), nom,
                ref: nombre(p.ref, 1, 10000, `« ${nom} » : le volume`),
                kcal: nombre(p.kcal, 1, 50000, `« ${nom} » : l’énergie`),
                prot: nombre(p.prot, 0, 5000, `« ${nom} » : la valeur des protides`),
                lip: nombre(p.lip, 0, 5000, `« ${nom} » : la valeur des lipides`),
                glu: nombre(p.glu, 0, 5000, `« ${nom} » : la valeur des glucides`)
            };
        });
        sansDoublon(produits, 'produits', 'Le produit');
        return { reglages: { version: 1, onglets, produits } };
    } catch (e) {
        if (e instanceof Error) return { erreur: 'Ce fichier de réglages est illisible.' };
        return { erreur: e.message, liste: e.liste, index: e.index };
    }
}

function chargerReglages() {
    try {
        const { reglages } = verifierReglages(JSON.parse(localStorage.getItem(CLE_REGLAGES)));
        if (reglages) return reglages;
    } catch (e) { /* stockage absent ou illisible : valeurs d'origine */ }
    return structuredClone(REGLAGES_ORIGINE);
}

let REGLAGES = chargerReglages();

// Renvoie false si le navigateur refuse l'enregistrement (les réglages restent actifs jusqu'au rechargement).
function enregistrerReglages(reglages) {
    REGLAGES = reglages;
    let ok = true;
    try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages)); } catch (e) { ok = false; }
    document.dispatchEvent(new Event('reglages-modifies'));
    return ok;
}
