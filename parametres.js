// Page Paramètres : on modifie un brouillon, appliqué seulement avec « Enregistrer ».
document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const EXEMPLE = { taille: 165, poids: 78 };

    const versTexte = v => String(v).replace('.', ',');
    function creerBrouillon(r) {
        return {
            onglets: r.onglets.map(o => ({ ...o, imcRef: versTexte(o.imcRef), seuil: versTexte(o.seuil),
                etats: o.etats.map(e => ({ nom: e.nom, kcal: e.kcal.map(versTexte), prot: e.prot.map(versTexte) })) })),
            produits: r.produits.map(p => ({ ...p, ...Object.fromEntries(['ref', 'kcal', 'prot', 'lip', 'glu'].map(k => [k, versTexte(p[k])])) }))
        };
    }

    let brouillon = creerBrouillon(REGLAGES);
    let modifie = false;
    let section = 'onglets';
    const choisi = { onglets: 0, produits: 0 };

    // --- Petits outils de construction (textContent partout : un nom importé n'est jamais interprété comme du HTML) ---
    function el(balise, props = {}, ...enfants) {
        const e = document.createElement(balise);
        Object.entries(props).forEach(([k, v]) => {
            if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else if (k in e) e[k] = v;
            else e.setAttribute(k, v);
        });
        e.append(...enfants);
        return e;
    }
    const bouton = (texte, classe, onclick, props = {}) => el('button', { type: 'button', className: classe, onclick, ...props }, texte);
    function champ(libelle, objet, cle, apres = () => {}, numerique = true) {
        const input = el('input', { type: 'text', value: objet[cle], autocomplete: 'off', maxLength: numerique ? 8 : 60,
            oninput: () => { objet[cle] = input.value; marquerModifie(); apres(); } });
        if (numerique) input.inputMode = 'decimal';
        return el('label', { className: 'input-group' }, el('span', {}, libelle), input);
    }

    function message(texte, erreur = false) {
        $('param-message').textContent = texte;
        $('param-message').classList.toggle('erreur', erreur);
    }
    function marquerModifie() {
        modifie = true;
        $('param-annuler').hidden = false;
        message('Modifications non enregistrées');
    }
    function changer(action) {
        action();
        marquerModifie();
        afficher();
    }
    function remplacerBrouillon(r) {
        brouillon = creerBrouillon(r);
        choisi.onglets = choisi.produits = 0;
        afficher();
    }

    // --- Onglets ---
    function apercu(onglet, etat) {
        const patient = calculerPatient(EXEMPLE.taille, EXEMPLE.poids, lireNombre(onglet.imcRef) || Infinity);
        const plage = (liste, d, unite) => {
            const n = liste.map(lireNombre).filter(Boolean).sort((a, b) => a - b);
            if (!n.length) return '--';
            const bornes = n.length > 1 ? [n[0], n[n.length - 1]] : n;
            return bornes.map(c => formater(patient.poidsBase * c, d)).join(' – ') + ' ' + unite;
        };
        return `Exemple pour ${EXEMPLE.taille} cm et ${EXEMPLE.poids} kg : ${plage(etat.kcal, 0, 'kcal/j')} et ${plage(etat.prot, 1, 'g/j')}`;
    }

    function valeurs(titre, unite, liste, apres) {
        return el('div', { className: 'param-valeurs' },
            el('span', { className: 'param-libelle' }, `${titre} (${unite})`),
            el('div', { className: 'param-liste-valeurs' },
                ...liste.map((v, i) => {
                    const input = el('input', { type: 'text', inputMode: 'decimal', value: v, maxLength: 6, 'aria-label': `${titre}, valeur ${i + 1}`,
                        oninput: () => { liste[i] = input.value; marquerModifie(); apres(); } });
                    return el('div', { className: 'param-valeur' }, input,
                        bouton('×', '', () => changer(() => liste.splice(i, 1)), { 'aria-label': `Retirer la valeur ${v}`, disabled: liste.length === 1 }));
                }),
                bouton('+ Valeur', 'btn-secondary', () => changer(() => liste.push('')))));
    }

    function formulaireOnglet(o) {
        const lignes = [];
        const majApercus = () => lignes.forEach(({ e, p }) => { p.textContent = apercu(o, e); });
        const titre = el('h2', {}, `Onglet ${o.nom}`);
        const etats = o.etats.map((e, i) => {
            const p = el('p', { className: 'param-apercu' });
            lignes.push({ e, p });
            const plusieurs = o.etats.length > 1;
            return el('div', { className: 'param-etat' },
                el('div', { className: 'param-ligne' },
                    ...(plusieurs ? [champ('Nom de l’état', e, 'nom', undefined, false)] : []),
                    valeurs('Énergie', 'kcal/kg/j', e.kcal, majApercus),
                    valeurs('Protéines', 'g/kg/j', e.prot, majApercus),
                    ...(plusieurs ? [bouton('Retirer', 'btn-danger', () => changer(() => o.etats.splice(i, 1)), { 'aria-label': `Retirer l’état ${e.nom}` })] : [])),
                p);
        });
        majApercus();
        return [
            el('div', { className: 'param-titre' }, titre,
                bouton('Supprimer l’onglet', 'btn-danger', () => changer(() => { brouillon.onglets.splice(choisi.onglets, 1); choisi.onglets = 0; }),
                    { disabled: brouillon.onglets.length === 1 })),
            el('div', { className: 'param-ligne' },
                champ('Nom de l’onglet', o, 'nom', () => { titre.textContent = `Onglet ${o.nom}`; afficherListe(); }, false),
                champ('Poids ajusté à IMC', o, 'imcRef', majApercus),
                champ('Dénutrition si IMC <', o, 'seuil')),
            el('div', { className: 'param-titre' }, el('h3', {}, 'Besoins journaliers'),
                bouton('+ Ajouter un état', 'btn-secondary', () => changer(() => {
                    const copie = structuredClone(o.etats[o.etats.length - 1]);
                    o.etats.push({ ...copie, nom: `État ${o.etats.length + 1}` });
                }), { title: 'Par exemple : dénutri / non dénutri' })),
            ...etats
        ];
    }

    // --- Produits ---
    // Compare les kcal saisies à celles des composants (4 / 9 / 4 kcal par gramme, hors fibres).
    function controler(p) {
        const [kcal, prot, lip, glu] = ['kcal', 'prot', 'lip', 'glu'].map(k => lireNombre(p[k]));
        if (!kcal || prot === null || lip === null || glu === null) return ['Remplissez toutes les valeurs pour lancer le contrôle.', ''];
        const calcul = 4 * prot + 9 * lip + 4 * glu;
        return Math.abs(calcul - kcal) / kcal > 0.1
            ? [`À vérifier : protides, lipides et glucides donnent environ ${formater(calcul, 0)} kcal, contre ${formater(kcal, 0)} saisies.`, 'alerte']
            : [`Valeurs cohérentes : les composants donnent environ ${formater(calcul, 0)} kcal.`, 'ok'];
    }

    function formulaireProduit(p) {
        const titre = el('h2', {}, `Produit ${p.nom}`);
        const composition = el('h3', {});
        const controle = el('p', { role: 'status' });
        const maj = () => {
            const [texte, classe] = controler(p);
            controle.textContent = texte;
            controle.className = 'param-controle ' + classe;
            composition.textContent = `Composition pour ${p.ref || '…'} ml`;
        };
        maj();
        return [
            el('div', { className: 'param-titre' }, titre,
                bouton('Supprimer le produit', 'btn-danger', () => changer(() => { brouillon.produits.splice(choisi.produits, 1); choisi.produits = 0; }),
                    { disabled: brouillon.produits.length === 1 })),
            el('div', { className: 'param-ligne' },
                champ('Nom du produit', p, 'nom', () => { titre.textContent = `Produit ${p.nom}`; afficherListe(); }, false),
                champ('Valeurs pour (ml)', p, 'ref', maj)),
            composition,
            el('div', { className: 'param-ligne' },
                champ('Énergie (kcal)', p, 'kcal', maj), champ('Protides (g)', p, 'prot', maj),
                champ('Lipides (g)', p, 'lip', maj), champ('Glucides (g)', p, 'glu', maj)),
            controle
        ];
    }

    // --- Affichage ---
    function afficherListe() {
        $('param-liste').replaceChildren(...brouillon[section].map((e, i) =>
            bouton(e.nom || 'Sans nom', 'param-item', () => { choisi[section] = i; afficher(); }, { 'aria-pressed': String(i === choisi[section]) })));
        $('param-liste').children[choisi[section]].scrollIntoView({ block: 'nearest' });
    }
    function afficher() {
        document.querySelectorAll('#param-section button').forEach(b => b.setAttribute('aria-pressed', b.dataset.section === section));
        $('param-ajouter').textContent = section === 'onglets' ? '+ Ajouter un onglet' : '+ Ajouter un produit';
        afficherListe();
        const e = brouillon[section][choisi[section]];
        $('param-formulaire').replaceChildren(...(section === 'onglets' ? formulaireOnglet(e) : formulaireProduit(e)));
    }

    document.querySelectorAll('#param-section button').forEach(b => b.addEventListener('click', () => {
        section = b.dataset.section;
        afficher();
    }));

    $('param-ajouter').addEventListener('click', () => {
        changer(() => {
            brouillon[section].push(section === 'onglets'
                ? { id: nouvelId(), nom: 'Nouvel onglet', imcRef: '25', seuil: '18,5', etats: [{ nom: 'Standard', kcal: ['', ''], prot: ['', ''] }] }
                : { id: nouvelId(), nom: 'Nouveau produit', ref: '500', kcal: '', prot: '', lip: '', glu: '' });
            choisi[section] = brouillon[section].length - 1;
        });
        $('param-formulaire').querySelector('input').select();
    });

    // Trie la liste affichée ; l'élément ouvert reste ouvert
    $('param-trier').addEventListener('click', () => {
        const liste = brouillon[section];
        const trie = [...liste].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true, sensitivity: 'base' }));
        if (trie.every((e, i) => e === liste[i])) {
            message('La liste est déjà dans l’ordre alphabétique');
            return;
        }
        const ouvert = liste[choisi[section]];
        changer(() => {
            brouillon[section] = trie;
            choisi[section] = trie.indexOf(ouvert);
        });
        message('Liste triée : cliquez sur Enregistrer pour garder cet ordre');
    });

    // --- Enregistrer / annuler / origine ---
    function terminer(texte) {
        modifie = false;
        $('param-annuler').hidden = true;
        message(texte);
    }

    $('param-enregistrer').addEventListener('click', () => {
        const { reglages, erreur, liste, index } = verifierReglages(brouillon);
        if (erreur) {
            if (liste) { section = liste; choisi[liste] = index; afficher(); }
            message(erreur, true);
            return;
        }
        const ok = enregistrerReglages(reglages);
        brouillon = creerBrouillon(reglages);
        afficher();
        terminer('Réglages enregistrés sur cet ordinateur');
        if (!ok) message('Le navigateur refuse l’enregistrement : les réglages seront perdus au rechargement. Exportez-les.', true);
    });

    $('param-annuler').addEventListener('click', () => {
        remplacerBrouillon(REGLAGES);
        terminer('Modifications annulées');
    });

    $('param-origine').addEventListener('click', () => {
        remplacerBrouillon(REGLAGES_ORIGINE);
        marquerModifie();
        message('Valeurs d’origine affichées : cliquez sur Enregistrer pour les appliquer');
    });

    // --- Export / import ---
    $('param-exporter').addEventListener('click', () => {
        if (modifie) {
            message('Enregistrez ou annulez vos modifications avant d’exporter', true);
            return;
        }
        const url = URL.createObjectURL(new Blob([JSON.stringify(REGLAGES, null, 2)], { type: 'application/json' }));
        const lien = el('a', { href: url, download: 'reglages-dietetique.json' });
        document.body.append(lien);
        lien.click();
        lien.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        message('Fichier reglages-dietetique.json exporté');
    });

    $('param-importer').addEventListener('click', () => $('param-fichier').click());
    $('param-fichier').addEventListener('change', async e => {
        const fichier = e.target.files[0];
        e.target.value = ''; // permet de réimporter le même fichier
        if (!fichier) return;
        let brut;
        try { brut = JSON.parse(await fichier.text()); } catch (err) {
            message('Import impossible : ce n’est pas un fichier de réglages', true);
            return;
        }
        const { reglages, erreur } = verifierReglages(brut);
        if (erreur) {
            message('Import impossible : ' + erreur, true);
            return;
        }
        remplacerBrouillon(reglages);
        marquerModifie();
        message(`${fichier.name} chargé : vérifiez puis cliquez sur Enregistrer`);
    });

    window.addEventListener('beforeunload', e => { if (modifie) e.preventDefault(); });

    afficher();
});
