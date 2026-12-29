const DECIMALES = { kcal: 0, prot: 1, lip: 1, glu: 1 };

function calculerPatient(tailleCm, poids, imcRef) {
    if (!(tailleCm > 0 && poids > 0)) return null;
    const m2 = (tailleCm / 100) ** 2;
    const imc = poids / m2;
    const poidsAjuste = imcRef * m2;
    const ajuste = imc > imcRef;
    return { imc, poidsAjuste, ajuste, poidsBase: ajuste ? poidsAjuste : poids };
}

function calculerApports(produit, volume) {
    const apports = {};
    Object.keys(DECIMALES).forEach(k => { apports[k] = produit[k] / produit.ref * volume; });
    return apports;
}

function formater(n, decimales) {
    return n.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const tailleInput = $('taille');
    const poidsInitialInput = $('poids-initial');
    const poidsActuelInput = $('poids-actuel');
    const themeToggle = $('theme-toggle');

    // onglet : vue affichée ; service : dernier onglet de besoins utilisé, repris par la nutrition entérale
    // choix : état retenu pour chaque onglet (ex. non dénutri / dénutri)
    const premier = REGLAGES.onglets[0].id;
    const etat = { onglet: premier, service: premier, choix: {} };

    // Produits administrés : chacun a son propre mode, volume de la journée OU vitesse sur 24 h
    const nouvelleLigne = () => ({ id: REGLAGES.produits[0].id, mode: 'volume', volume: '', vitesse: '' });
    let lignes = [nouvelleLigne()];

    function profilActif() {
        const o = REGLAGES.onglets.find(x => x.id === etat.service);
        const e = o.etats[etat.choix[o.id] || 0];
        return { ...e, nom: o.etats.length > 1 ? `${o.nom} – ${e.nom}` : o.nom, imcRef: o.imcRef, seuil: o.seuil, etats: o.etats };
    }

    // --- Affichage animé des valeurs ---
    const animations = new Map();
    const valeurs = new WeakMap();

    // valeur null => "--"
    function afficher(el, valeur, decimales, signe = false) {
        const texte = n => {
            const s = formater(Math.abs(n), decimales);
            return n < 0 ? '-' + s : (signe && n > 0 ? '+' + s : s);
        };
        const depart = valeurs.get(el);
        cancelAnimationFrame(animations.get(el));
        if (valeur === null) {
            valeurs.delete(el);
            el.textContent = '--';
            return;
        }
        valeurs.set(el, valeur);
        if (depart === undefined || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            el.textContent = texte(valeur);
            return;
        }
        const debut = performance.now();
        const step = maintenant => {
            const p = Math.min(Math.max((maintenant - debut) / 400, 0), 1);
            const ease = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
            el.textContent = texte(p === 1 ? valeur : depart + (valeur - depart) * ease);
            if (p < 1) animations.set(el, requestAnimationFrame(step));
        };
        animations.set(el, requestAnimationFrame(step));
    }

    // --- Vue Besoins ---
    function creerLignes(conteneur, coefs, unite) {
        conteneur.replaceChildren(...coefs.map((coef, i) => {
            const ligne = document.createElement('div');
            ligne.className = 'need-item' + (etat.service === 'geriatrie' && i === 0 ? ' alert' : '');
            ligne.innerHTML = `<span class="need-label">${String(coef).replace('.', ',')} ${unite}/kg/j</span>
                <div class="need-value"><span data-coef="${coef}">--</span> <small>${unite}/j</small></div>`;
            return ligne;
        }));
    }

    function calculerBesoins() {
        const pInit = parseFloat(poidsInitialInput.value);
        const pActuel = parseFloat(poidsActuelInput.value);
        const profil = profilActif();
        const patient = calculerPatient(parseFloat(tailleInput.value), pActuel, profil.imcRef);

        const badge = $('imc-badge');
        const barre = $('imc-progress');
        if (patient) {
            const [texte, classe, couleur] =
                patient.imc < profil.seuil ? ['Dénutrition', 'under', 'var(--status-under)'] :
                patient.imc < 25 ? ['Normal', 'normal', 'var(--status-normal)'] :
                patient.imc < 30 ? ['Surpoids', 'over', 'var(--status-over)'] :
                ['Obésité', 'obese', 'var(--status-obese)'];
            badge.textContent = texte;
            badge.className = 'badge ' + classe;
            barre.style.width = Math.min(patient.imc / 40 * 100, 100) + '%';
            barre.style.backgroundColor = couleur;
        } else {
            badge.textContent = 'À définir';
            badge.className = 'badge';
            barre.style.width = '0%';
        }

        afficher($('res-imc'), patient && patient.imc, 1);
        afficher($('res-poids-base'), patient && patient.poidsBase, 1);
        afficher($('res-poids-cible'), patient && patient.poidsAjuste, 1);
        $('row-poids-ajuste').style.display = patient && patient.ajuste ? 'flex' : 'none';

        document.querySelectorAll('#besoins-kcal [data-coef]').forEach(el =>
            afficher(el, patient && patient.poidsBase * el.dataset.coef, 0));
        document.querySelectorAll('#besoins-prot [data-coef]').forEach(el =>
            afficher(el, patient && patient.poidsBase * el.dataset.coef, 1));

        const suivi = pInit > 0 && pActuel > 0;
        afficher($('res-perte-kg'), suivi ? pActuel - pInit : null, 1, true);
        afficher($('res-perte-pct'), suivi ? (pActuel - pInit) / pInit * 100 : null, 1, true);
    }

    // --- Vue Nutrition entérale ---
    function comparer(cle, valeur, coefs, unite, patient) {
        const bloc = $('cmp-' + cle);
        bloc.hidden = !patient;
        if (!patient) return;

        const d = DECIMALES[cle];
        const min = patient.poidsBase * coefs[0];
        const max = patient.poidsBase * coefs[coefs.length - 1];
        const echelle = max * 1.3;
        bloc.querySelector('.jauge-cible').style.left = min / echelle * 100 + '%';
        bloc.querySelector('.jauge-cible').style.width = (max - min) / echelle * 100 + '%';
        bloc.querySelector('.jauge-valeur').style.width = Math.min((valeur || 0) / echelle * 100, 100) + '%';
        bloc.querySelector('.cmp-plage').textContent = `${formater(min, d)} – ${formater(max, d)} ${unite}/j`;

        // Comparaison sur les valeurs arrondies, pour rester cohérent avec ce qui est affiché
        const arrondi = n => Number(n.toFixed(d));
        let texte = 'Dans la fourchette';
        if (valeur === null) texte = 'Saisissez un volume ou une vitesse';
        else if (arrondi(valeur) < arrondi(min)) texte = `Il manque ${formater(arrondi(min) - arrondi(valeur), d)} ${unite} pour atteindre le minimum`;
        else if (arrondi(valeur) > arrondi(max)) texte = `Dépasse le maximum de ${formater(arrondi(valeur) - arrondi(max), d)} ${unite}`;
        bloc.querySelector('.cmp-texte').textContent = texte;
    }

    function volumeLigne(l) {
        const v = l.mode === 'volume' ? parseFloat(l.volume) : parseFloat(l.vitesse) * 24;
        return v > 0 ? v : 0;
    }
    const produitLigne = l => REGLAGES.produits.find(p => p.id === l.id);
    const formaterVolume = v => formater(v, v % 1 ? 1 : 0);

    function creerLignesProduits() {
        const plusieurs = lignes.length > 1;
        $('ne-lignes').classList.toggle('plusieurs', plusieurs);
        $('ne-lignes').replaceChildren(...lignes.map((l, i) => {
            const bloc = $('modele-ligne').content.firstElementChild.cloneNode(true);
            const q = s => bloc.querySelector(s);
            const structure = () => { creerLignesProduits(); calculerEnterale(); };

            q('.ne-produit').append(...REGLAGES.produits.map(p => new Option(p.nom, p.id)));
            q('.ne-produit').value = l.id;
            q('.ne-produit').addEventListener('change', e => { l.id = e.target.value; calculerEnterale(); });

            q('.ligne-retirer').hidden = !plusieurs;
            q('.ligne-retirer').addEventListener('click', () => {
                lignes.splice(i, 1);
                structure();
                $('ne-ajouter').focus();
            });

            bloc.querySelectorAll('[data-mode]').forEach(b => {
                b.setAttribute('aria-pressed', b.dataset.mode === l.mode);
                b.addEventListener('click', () => {
                    l.mode = b.dataset.mode;
                    structure();
                    $('ne-lignes').children[i].querySelector('.ne-' + l.mode).focus();
                });
            });
            q('.champ-volume').hidden = l.mode !== 'volume';
            q('.vitesse').hidden = l.mode !== 'vitesse';
            ['volume', 'vitesse'].forEach(cle => {
                const input = q('.ne-' + cle);
                input.value = l[cle];
                input.addEventListener('input', () => { l[cle] = input.value; calculerEnterale(); });
            });
            return bloc;
        }));
    }

    function calculerEnterale() {
        const plusieurs = lignes.length > 1;
        const total = Object.fromEntries(Object.keys(DECIMALES).map(k => [k, 0]));
        let volumeTotal = 0;

        lignes.forEach((l, i) => {
            const volume = volumeLigne(l);
            const a = calculerApports(produitLigne(l), volume);
            volumeTotal += volume;
            Object.keys(total).forEach(k => { total[k] += a[k]; });

            let detail = '';
            if (plusieurs) {
                detail = volume
                    ? `${formaterVolume(volume)} ml/j : ${formater(a.kcal, 0)} kcal, ${formater(a.prot, 1)} g de protides`
                    : 'Non compté : saisissez un volume ou une vitesse';
            } else if (l.mode === 'vitesse') {
                detail = volume ? `V × 24 h = ${formaterVolume(volume)} ml par jour` : 'V × 24 h = volume par jour';
            }
            $('ne-lignes').children[i].querySelector('.ligne-detail').textContent = detail;
        });

        const apports = volumeTotal > 0 ? total : null;
        Object.keys(DECIMALES).forEach(k => afficher($('ne-' + k), apports && apports[k], DECIMALES[k]));
        $('ne-choisi').textContent = plusieurs
            ? `Total des ${lignes.length} produits : ${formaterVolume(volumeTotal)} ml/j`
            : produitLigne(lignes[0]).nom;

        const profil = profilActif();
        const taille = parseFloat(tailleInput.value);
        const poids = parseFloat(poidsActuelInput.value);
        const patient = calculerPatient(taille, poids, profil.imcRef);
        const infos = patient
            ? [profil.nom, `${tailleInput.value} cm, ${poidsActuelInput.value.replace('.', ',')} kg`, `IMC ${formater(patient.imc, 1)}`,
                `Poids retenu ${formater(patient.poidsBase, 1)} kg`]
            : ['Aucune fiche remplie. Saisissez la taille et le poids actuel pour comparer aux besoins.'];
        $('ne-fiche').replaceChildren(...infos.map((t, i) => {
            const el = document.createElement(patient && i === 0 ? 'strong' : 'span');
            el.textContent = t;
            return el;
        }));
        $('btn-fiche').textContent = patient ? 'Modifier la fiche' : 'Remplir la fiche';

        comparer('kcal', apports && apports.kcal, profil.kcal, 'kcal', patient);
        comparer('prot', apports && apports.prot, profil.prot, 'g', patient);
    }

    // --- Navigation ---
    function marquer(selecteur, cle, valeur) {
        document.querySelectorAll(selecteur).forEach(b => b.setAttribute('aria-pressed', b.dataset[cle] === valeur));
    }

    function creerOnglets() {
        document.querySelectorAll('.tab-service').forEach(b => b.remove());
        $('tab-enterale').before(...REGLAGES.onglets.map(o => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'tab tab-service';
            b.dataset.tab = o.id;
            b.textContent = o.nom;
            b.addEventListener('click', () => ouvrir(o.id));
            return b;
        }));
    }

    // Après un changement de réglages : un produit supprimé quitte la liste, il n'est jamais remplacé par un autre
    function actualiserProduits() {
        lignes = lignes.filter(produitLigne);
        if (!lignes.length) lignes = [nouvelleLigne()];
        creerLignesProduits();
    }

    function creerChoixEtat(etats) {
        $('choix-etat').hidden = etats.length < 2;
        $('choix-etat').replaceChildren(...etats.map((e, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = e.nom;
            b.setAttribute('aria-pressed', i === (etat.choix[etat.service] || 0));
            b.addEventListener('click', () => {
                etat.choix[etat.service] = i;
                rafraichir();
                $('choix-etat').children[i].focus();
            });
            return b;
        }));
    }

    function rafraichir() {
        marquer('.tab', 'tab', etat.onglet);
        $('vue-besoins').hidden = etat.onglet !== etat.service;
        $('vue-enterale').hidden = etat.onglet !== 'enterale';
        $('vue-parametres').hidden = etat.onglet !== 'parametres';

        const profil = profilActif();
        creerChoixEtat(profil.etats);
        document.querySelectorAll('.imc-ref').forEach(el => { el.textContent = String(profil.imcRef).replace('.', ','); });
        creerLignes($('besoins-kcal'), profil.kcal, 'kcal');
        creerLignes($('besoins-prot'), profil.prot, 'g');
        calculerBesoins();
        calculerEnterale();
    }

    function ouvrir(onglet) {
        etat.onglet = onglet;
        if (onglet !== 'enterale' && onglet !== 'parametres') etat.service = onglet;
        rafraichir();
    }

    $('tab-enterale').addEventListener('click', () => ouvrir('enterale'));
    $('tab-parametres').addEventListener('click', () => ouvrir('parametres'));
    document.addEventListener('reglages-modifies', () => {
        if (!REGLAGES.onglets.some(o => o.id === etat.service)) etat.service = REGLAGES.onglets[0].id;
        REGLAGES.onglets.forEach(o => { if (!o.etats[etat.choix[o.id]]) delete etat.choix[o.id]; });
        creerOnglets();
        actualiserProduits();
        rafraichir();
    });
    $('ne-ajouter').addEventListener('click', () => {
        // Propose d'abord un produit qui n'est pas déjà dans la liste
        const libre = REGLAGES.produits.find(p => !lignes.some(l => l.id === p.id)) || REGLAGES.produits[0];
        lignes.push({ ...nouvelleLigne(), id: libre.id });
        creerLignesProduits();
        calculerEnterale();
        const derniere = $('ne-lignes').lastElementChild;
        derniere.scrollIntoView({ block: 'nearest' });
        derniere.querySelector('.ne-produit').focus();
    });
    $('btn-fiche').addEventListener('click', () => {
        ouvrir(etat.service);
        tailleInput.focus();
    });

    // --- Saisie ---
    themeToggle.addEventListener('click', () => {
        const sombre = document.body.classList.toggle('dark-mode');
        themeToggle.textContent = sombre ? '☀️' : '🌙';
        themeToggle.title = sombre ? 'Passer en mode clair' : 'Passer en mode sombre';
    });

    const inputs = [tailleInput, poidsInitialInput, poidsActuelInput];

    $('btn-reset').addEventListener('click', () => {
        inputs.forEach(input => { input.value = ''; });
        calculerBesoins();
        tailleInput.focus();
    });

    // Entrée passe au champ suivant
    inputs.forEach((input, i) => {
        input.addEventListener('input', calculerBesoins);
        input.addEventListener('keydown', e => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (inputs[i + 1]) inputs[i + 1].focus();
            else input.blur();
        });
    });


    creerOnglets();
    actualiserProduits();
    rafraichir();
    tailleInput.focus();
});
