// =========================================================
// CONFIGURATION SUPABASE
// =========================================================
const SUPABASE_URL = 'https://tsvszkwrvempllfgbqpp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KnvrnprKiIvtoQmMJI9r5Q_dEAbOnZ-';
const ADMIN_PIN = '2026'; // Code d'accès rapide à la partie gestion

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// État global
let allSeances = [];
let allReservations = [];
let selectedSeance = null;
let creationMode = 'single';
let isAdminUnlocked = false;

// =========================================================
// INITIALISATION
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    lucide.createIcons();
    initDefaultCategoryRows();
    await loadAllData();
});

async function loadAllData() {
    try {
        // Charger séances + catégories liées
        const { data: seances, error: errS } = await sb
            .from('seances')
            .select(`*, seance_categories(*)`)
            .order('date_heure', { ascending: true });

        if (errS) throw errS;
        allSeances = seances || [];

        // Charger réservations
        const { data: resas, error: errR } = await sb
            .from('reservations')
            .select(`*, seances(date_heure, titre_special), seance_categories(nom)`)
            .order('created_at', { ascending: false });

        if (!errR) allReservations = resas || [];

        populateMonthFilter();
        renderPublicSeances();
        renderAdminDashboard();
    } catch (e) {
        console.error('Erreur Supabase:', e);
        document.getElementById('public-seances-grid').innerHTML = `
            <div class="col-span-full bg-red-950/50 border border-red-500/40 rounded-2xl p-6 text-center">
                <p class="text-red-200 font-semibold">Connexion à la billetterie en attente de configuration.</p>
                <p class="text-xs text-red-300/80 mt-1">Vérifie que tu as bien exécuté le script SQL dans Supabase.</p>
            </div>
        `;
    }
}

// =========================================================
// NAVIGATION & MODALES
// =========================================================
function switchView(view) {
    document.getElementById('view-public').classList.toggle('hidden', view !== 'public');
    document.getElementById('view-admin').classList.toggle('hidden', view !== 'admin');

    const btnPub = document.getElementById('nav-public');
    const btnAdm = document.getElementById('nav-admin');

    if (view === 'public') {
        btnPub.className = 'px-4 py-2 rounded-full text-sm font-medium bg-or/20 text-orClair border border-or/40 transition';
        btnAdm.className = 'px-4 py-2 rounded-full text-sm font-medium text-ivoire/70 hover:text-orClair border border-transparent hover:border-or/30 flex items-center gap-2 transition';
    } else {
        btnAdm.className = 'px-4 py-2 rounded-full text-sm font-medium bg-or/20 text-orClair border border-or/40 flex items-center gap-2 transition';
        btnPub.className = 'px-4 py-2 rounded-full text-sm font-medium text-ivoire/70 hover:text-orClair border border-transparent hover:border-or/30 transition';
    }
}

function openAdminGate() {
    if (isAdminUnlocked) {
        switchView('admin');
    } else {
        document.getElementById('admin-pin-input').value = '';
        document.getElementById('modal-pin').classList.remove('hidden');
    }
}

function verifyAdminPin() {
    const val = document.getElementById('admin-pin-input').value;
    if (val === ADMIN_PIN) {
        isAdminUnlocked = true;
        closeModal('modal-pin');
        switchView('admin');
    } else {
        alert('Code gestionnaire incorrect.');
    }
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

// =========================================================
// AFFICHAGE PUBLIC & RÉSERVATION
// =========================================================
function populateMonthFilter() {
    const select = document.getElementById('filter-month');
    const currentVal = select.value;
    const months = new Map();

    allSeances.forEach(s => {
        const d = new Date(s.date_heure);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        months.set(key, label.charAt(0).toUpperCase() + label.slice(1));
    });

    select.innerHTML = '<option value="all">Toutes les dates</option>';
    months.forEach((label, key) => {
        select.innerHTML += `<option value="${key}">${label}</option>`;
    });
    if ([...months.keys()].includes(currentVal)) select.value = currentVal;
}

function renderPublicSeances() {
    const grid = document.getElementById('public-seances-grid');
    const filter = document.getElementById('filter-month').value;

    const filtered = allSeances.filter(s => {
        if (filter === 'all') return true;
        const d = new Date(s.date_heure);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return key === filter;
    });

    if (filtered.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full text-center py-16 bg-veloursClair/40 art-nouveau-border rounded-3xl">
                <i data-lucide="calendar-x" class="w-10 h-10 text-or/60 mx-auto mb-3"></i>
                <p class="font-theatre text-2xl text-orClair">Aucune représentation programmée sur cette période</p>
                <p class="text-xs text-ivoire/60 mt-1">Rendez-vous dans l'Espace Gestion pour ouvrir la billetterie.</p>
            </div>
        `;
        lucide.createIcons();
        return;
    }

    grid.innerHTML = filtered.map(s => {
        const d = new Date(s.date_heure);
        const dateStr = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const timeStr = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

        const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
        const totalRestantes = cats.reduce((acc, c) => acc + c.places_restantes, 0);
        const minPrix = cats.length ? Math.min(...cats.map(c => Number(c.prix))) : 0;
        const isSoldOut = s.statut === 'complet' || totalRestantes === 0;

        return `
            <div class="bg-veloursClair/85 art-nouveau-border rounded-3xl p-6 flex flex-col justify-between hover:border-or/70 transition group">
                <div>
                    <div class="flex items-center justify-between gap-2 mb-3">
                        <span class="text-xs uppercase tracking-widest text-or font-semibold">${s.titre_special}</span>
                        ${isSoldOut
                            ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">COMPLET</span>`
                            : `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${totalRestantes} places</span>`
                        }
                    </div>

                    <h3 class="font-theatre text-2xl font-bold text-ivoire capitalize">${dateStr}</h3>
                    <div class="flex items-center gap-2 text-orClair text-sm mt-1 mb-5">
                        <i data-lucide="clock" class="w-4 h-4 text-or"></i>
                        <span>Lever de rideau à <strong>${timeStr}</strong></span>
                    </div>

                    <div class="space-y-1.5 border-t border-or/15 pt-4 mb-6">
                        ${cats.map(c => `
                            <div class="flex items-center justify-between text-xs">
                                <span class="flex items-center gap-2 text-ivoire/85">
                                    <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${c.couleur}"></span>
                                    ${c.nom} <span class="text-ivoire/45">(${c.zone})</span>
                                </span>
                                <span class="font-semibold text-orClair">${Number(c.prix).toFixed(0)} €</span>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="pt-3 border-t border-or/15 flex items-center justify-between">
                    <div>
                        <span class="text-[11px] text-ivoire/55 block">À partir de</span>
                        <span class="text-lg font-bold text-or">${minPrix} €</span>
                    </div>
                    <button 
                        onclick="openBookingModal('${s.id}')" 
                        ${isSoldOut ? 'disabled' : ''}
                        class="${isSoldOut ? 'bg-white/10 text-white/40 cursor-not-allowed' : 'btn-gold'} px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider">
                        ${isSoldOut ? 'Complet' : 'Réserver'}
                    </button>
                </div>
            </div>
        `;
    }).join('');
    lucide.createIcons();
}

function openBookingModal(seanceId) {
    selectedSeance = allSeances.find(s => s.id === seanceId);
    if (!selectedSeance) return;

    document.getElementById('booking-step-form').classList.remove('hidden');
    document.getElementById('booking-step-success').classList.add('hidden');

    const d = new Date(selectedSeance.date_heure);
    document.getElementById('modal-seance-title').textContent = selectedSeance.titre_special;
    document.getElementById('modal-seance-date').textContent = d.toLocaleDateString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const cats = (selectedSeance.seance_categories || []).sort((a, b) => b.prix - a.prix);
    const container = document.getElementById('booking-categories-list');

    container.innerHTML = cats.map((c, idx) => {
        const disabled = c.places_restantes <= 0;
        return `
            <label class="flex items-center justify-between p-3.5 rounded-xl border ${disabled ? 'border-white/10 opacity-45 cursor-not-allowed' : 'border-or/30 bg-velours/70 hover:border-or cursor-pointer'} transition">
                <div class="flex items-center gap-3">
                    <input type="radio" name="book-cat" value="${c.id}" data-prix="${c.prix}" data-max="${c.places_restantes}" ${disabled ? 'disabled' : (idx === 0 ? 'checked' : '')} onchange="updateBookingTotal()" class="accent-or w-4 h-4">
                    <div>
                        <span class="font-semibold text-sm text-ivoire flex items-center gap-2">
                            <span class="w-2.5 h-2.5 rounded-full" style="background:${c.couleur}"></span>
                            ${c.nom}
                        </span>
                        <span class="text-xs text-ivoire/60">${c.zone} • ${c.places_restantes} place(s) restante(s)</span>
                    </div>
                </div>
                <span class="font-bold text-or text-base">${Number(c.prix).toFixed(2)} €</span>
            </label>
        `;
    }).join('');

    // Sélectionner automatiquement la 1ère catégorie disponible
    const firstAvailable = container.querySelector('input[type="radio"]:not(:disabled)');
    if (firstAvailable) firstAvailable.checked = true;

    updateBookingTotal();
    document.getElementById('modal-booking').classList.remove('hidden');
}

function updateBookingTotal() {
    const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
    const qtyInput = document.getElementById('book-qty');
    if (!selectedRadio) {
        document.getElementById('book-total-price').textContent = '0,00 €';
        return;
    }
    const prix = parseFloat(selectedRadio.dataset.prix);
    const max = parseInt(selectedRadio.dataset.max, 10);
    if (parseInt(qtyInput.value, 10) > max) qtyInput.value = max;

    const total = prix * (parseInt(qtyInput.value, 10) || 1);
    document.getElementById('book-total-price').textContent = total.toFixed(2).replace('.', ',') + ' €';
}

async function submitBooking(e) {
    e.preventDefault();
    const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
    if (!selectedRadio) return alert('Veuillez choisir une catégorie.');

    const btn = document.getElementById('btn-submit-booking');
    btn.disabled = true;
    btn.textContent = 'Réservation en cours...';

    const catId = selectedRadio.value;
    const qty = parseInt(document.getElementById('book-qty').value, 10);
    const nom = document.getElementById('book-name').value.trim();
    const email = document.getElementById('book-email').value.trim();

    try {
        const { data, error } = await sb.rpc('reserver_billets', {
            p_seance_id: selectedSeance.id,
            p_categorie_id: catId,
            p_client_nom: nom,
            p_client_email: email,
            p_quantite: qty
        });

        if (error) throw error;

        // Afficher le billet de confirmation
        const catObj = selectedSeance.seance_categories.find(c => c.id === catId);
        document.getElementById('ticket-ref').textContent = data.reference;
        document.getElementById('ticket-details').innerHTML = `
            <div><strong>Titulaire :</strong> ${nom}</div>
            <div><strong>Date :</strong> ${new Date(selectedSeance.date_heure).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}</div>
            <div><strong>Placement :</strong> ${catObj.nom} (${catObj.zone})</div>
            <div><strong>Quantité :</strong> ${qty} billet(s) — <strong>${Number(data.montant_total).toFixed(2)} €</strong></div>
        `;

        document.getElementById('booking-step-form').classList.add('hidden');
        document.getElementById('booking-step-success').classList.remove('hidden');

        await loadAllData();
    } catch (err) {
        alert(err.message || 'Erreur lors de la réservation.');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Confirmer la réservation';
    }
}

// =========================================================
// ESPACE GESTION (ADMIN) : CRÉATION MULTIPLE & SUIVI
// =========================================================
function openBulkModal() {
    document.getElementById('modal-bulk').classList.remove('hidden');
}

function setCreationMode(mode) {
    creationMode = mode;
    document.getElementById('fields-single').classList.toggle('hidden', mode !== 'single');
    document.getElementById('fields-multi').classList.toggle('hidden', mode !== 'multi');

    document.getElementById('mode-single-btn').className = mode === 'single'
        ? 'py-2 rounded-lg text-sm font-semibold bg-or text-velours transition'
        : 'py-2 rounded-lg text-sm font-semibold text-ivoire/70 transition';
    document.getElementById('mode-multi-btn').className = mode === 'multi'
        ? 'py-2 rounded-lg text-sm font-semibold bg-or text-velours transition'
        : 'py-2 rounded-lg text-sm font-semibold text-ivoire/70 transition';
}

function initDefaultCategoryRows() {
    const defaults = [
        { nom: 'Carré Or', zone: 'Orchestre Central & 1er Balcon Face', prix: 75, quota: 120, couleur: '#D4AF37' },
        { nom: 'Catégorie 1', zone: 'Orchestre & 1er Balcon', prix: 58, quota: 250, couleur: '#E57373' },
        { nom: 'Catégorie 2', zone: '1er & 2e Balcon', prix: 42, quota: 300, couleur: '#64B5F6' },
        { nom: 'Catégorie 3', zone: '2e Balcon Haut', prix: 28, quota: 180, couleur: '#81C784' }
    ];
    const container = document.getElementById('bulk-categories-container');
    container.innerHTML = '';
    defaults.forEach(c => addCategoryRow(c));
}

function addCategoryRow(data = { nom: '', zone: 'Orchestre', prix: 50, quota: 100, couleur: '#D4AF37' }) {
    const container = document.getElementById('bulk-categories-container');
    const row = document.createElement('div');
    row.className = 'cat-row grid grid-cols-12 gap-2 items-center bg-velours p-2.5 rounded-xl border border-or/20';
    row.innerHTML = `
        <input type="color" value="${data.couleur}" class="cat-color col-span-1 h-8 w-full bg-transparent cursor-pointer rounded">
        <input type="text" placeholder="Catégorie" value="${data.nom}" required class="cat-nom col-span-3 bg-veloursClair border border-or/30 rounded-lg px-2.5 py-1.5 text-xs text-ivoire">
        <input type="text" placeholder="Zone salle" value="${data.zone}" required class="cat-zone col-span-4 bg-veloursClair border border-or/30 rounded-lg px-2.5 py-1.5 text-xs text-ivoire">
        <input type="number" step="0.5" placeholder="Prix €" value="${data.prix}" required class="cat-prix col-span-2 bg-veloursClair border border-or/30 rounded-lg px-2.5 py-1.5 text-xs text-ivoire">
        <div class="col-span-2 flex items-center gap-1">
            <input type="number" placeholder="Quota" value="${data.quota}" required class="cat-quota w-full bg-veloursClair border border-or/30 rounded-lg px-2.5 py-1.5 text-xs text-ivoire">
            <button type="button" onclick="this.closest('.cat-row').remove()" class="text-red-400 hover:text-red-300 p-1">✕</button>
        </div>
    `;
    container.appendChild(row);
}

async function submitBulkSeances(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-save-seances');
    btn.disabled = true;
    btn.textContent = 'Création en cours...';

    // 1. Récupérer le modèle de catégories
    const catRows = [...document.querySelectorAll('.cat-row')];
    const categoriesTemplate = catRows.map(r => ({
        couleur: r.querySelector('.cat-color').value,
        nom: r.querySelector('.cat-nom').value.trim(),
        zone: r.querySelector('.cat-zone').value.trim(),
        prix: parseFloat(r.querySelector('.cat-prix').value),
        quota: parseInt(r.querySelector('.cat-quota').value, 10)
    }));

    if (categoriesTemplate.length === 0) {
        btn.disabled = false;
        btn.textContent = 'Générer & Publier';
        return alert('Ajoute au moins une catégorie de places.');
    }

    // 2. Construire la liste des dates/heures à insérer
    const seancesToCreate = [];

    if (creationMode === 'single') {
        const dateVal = document.getElementById('single-date').value;
        const timeVal = document.getElementById('single-time').value;
        const titleVal = document.getElementById('single-title').value.trim();
        if (!dateVal || !timeVal) {
            btn.disabled = false;
            btn.textContent = 'Générer & Publier';
            return alert('Renseigne la date et l’heure.');
        }
        seancesToCreate.push({
            date_heure: new Date(`${dateVal}T${timeVal}:00`).toISOString(),
            titre_special: titleVal || 'Représentation Officielle'
        });
    } else {
        const startStr = document.getElementById('multi-start').value;
        const endStr = document.getElementById('multi-end').value;
        const times = document.getElementById('multi-times').value.split(',').map(t => t.trim()).filter(Boolean);
        const allowedDays = [...document.querySelectorAll('.multi-day:checked')].map(cb => parseInt(cb.value, 10));
        const titleVal = document.getElementById('multi-title').value.trim();

        if (!startStr || !endStr || times.length === 0 || allowedDays.length === 0) {
            btn.disabled = false;
            btn.textContent = 'Générer & Publier';
            return alert('Complète la période, les jours et les horaires.');
        }

        let current = new Date(`${startStr}T12:00:00`);
        const end = new Date(`${endStr}T12:00:00`);

        while (current <= end) {
            if (allowedDays.includes(current.getDay())) {
                const yyyy = current.getFullYear();
                const mm = String(current.getMonth() + 1).padStart(2, '0');
                const dd = String(current.getDate()).padStart(2, '0');
                times.forEach(t => {
                    seancesToCreate.push({
                        date_heure: new Date(`${yyyy}-${mm}-${dd}T${t}:00`).toISOString(),
                        titre_special: titleVal || 'Représentation Officielle'
                    });
                });
            }
            current.setDate(current.getDate() + 1);
        }
    }

    if (seancesToCreate.length === 0) {
        btn.disabled = false;
        btn.textContent = 'Générer & Publier';
        return alert('Aucune séance ne correspond aux jours choisis sur cette période.');
    }

    try {
        // Insérer toutes les séances
        const { data: insertedSeances, error: errIns } = await sb
            .from('seances')
            .insert(seancesToCreate)
            .select();

        if (errIns) throw errIns;

        // Préparer toutes les catégories liées
        const allCatsToInsert = [];
        insertedSeances.forEach(s => {
            categoriesTemplate.forEach(ct => {
                allCatsToInsert.push({
                    seance_id: s.id,
                    nom: ct.nom,
                    zone: ct.zone,
                    couleur: ct.couleur,
                    prix: ct.prix,
                    quota_total: ct.quota,
                    places_restantes: ct.quota
                });
            });
        });

        const { error: errCats } = await sb.from('seance_categories').insert(allCatsToInsert);
        if (errCats) throw errCats;

        closeModal('modal-bulk');
        await loadAllData();
        alert(`${insertedSeances.length} séance(s) créée(s) avec succès !`);
    } catch (err) {
        alert('Erreur création : ' + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = 'Générer & Publier';
    }
}

function switchAdminTab(tab) {
    document.getElementById('admin-tab-seances').classList.toggle('hidden', tab !== 'seances');
    document.getElementById('admin-tab-reservations').classList.toggle('hidden', tab !== 'reservations');

    document.getElementById('tab-btn-seances').className = tab === 'seances'
        ? 'pb-3 px-2 text-sm font-semibold border-b-2 border-or text-orClair'
        : 'pb-3 px-2 text-sm font-semibold border-b-2 border-transparent text-ivoire/60 hover:text-ivoire';
    document.getElementById('tab-btn-reservations').className = tab === 'reservations'
        ? 'pb-3 px-2 text-sm font-semibold border-b-2 border-or text-orClair'
        : 'pb-3 px-2 text-sm font-semibold border-b-2 border-transparent text-ivoire/60 hover:text-ivoire';
}

function renderAdminDashboard() {
    // KPIs
    let totalBillets = 0;
    let totalRestantes = 0;
    let totalCA = 0;

    allSeances.forEach(s => {
        (s.seance_categories || []).forEach(c => {
            totalRestantes += c.places_restantes;
        });
    });

    allReservations.forEach(r => {
        totalBillets += r.quantite;
        totalCA += Number(r.montant_total);
    });

    document.getElementById('kpi-seances').textContent = allSeances.length;
    document.getElementById('kpi-billets').textContent = totalBillets;
    document.getElementById('kpi-restantes').textContent = totalRestantes;
    document.getElementById('kpi-ca').textContent = totalCA.toLocaleString('fr-FR') + ' €';

    // Liste admin des séances
    const list = document.getElementById('admin-tab-seances');
    if (allSeances.length === 0) {
        list.innerHTML = `<p class="text-sm text-ivoire/60">Aucune séance créée pour le moment.</p>`;
    } else {
        list.innerHTML = allSeances.map(s => {
            const d = new Date(s.date_heure);
            const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
            return `
                <div class="bg-veloursClair/80 art-nouveau-border rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="font-bold text-ivoire capitalize">${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                            <span class="text-xs px-2 py-0.5 rounded bg-or/20 text-orClair">${s.titre_special}</span>
                        </div>
                        <div class="flex flex-wrap gap-3 mt-2.5">
                            ${cats.map(c => `
                                <div class="text-xs bg-velours px-3 py-1.5 rounded-lg border border-or/20 flex items-center gap-2">
                                    <span class="w-2 h-2 rounded-full" style="background:${c.couleur}"></span>
                                    <span>${c.nom} (${c.prix}€) :</span>
                                    <strong class="text-orClair">${c.places_restantes}/${c.quota_total}</strong>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    <div class="flex items-center gap-2 self-end lg:self-center">
                        <button onclick="deleteSeance('${s.id}')" class="px-3 py-2 rounded-lg bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-500/30 text-xs flex items-center gap-1.5">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Supprimer
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Tableau des réservations
    const tbody = document.getElementById('admin-reservations-body');
    tbody.innerHTML = allReservations.map(r => `
        <tr class="hover:bg-white/5">
            <td class="p-4 font-mono text-xs text-or">${r.reference}</td>
            <td class="p-4">
                <div class="font-semibold text-ivoire">${r.client_nom}</div>
                <div class="text-xs text-ivoire/55">${r.client_email}</div>
            </td>
            <td class="p-4 text-xs">${r.seances ? new Date(r.seances.date_heure).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '-'}</td>
            <td class="p-4 text-xs">${r.seance_categories ? r.seance_categories.nom : '-'}</td>
            <td class="p-4 font-bold">${r.quantite}</td>
            <td class="p-4 font-bold text-emerald-400">${Number(r.montant_total).toFixed(2)} €</td>
        </tr>
    `).join('');

    lucide.createIcons();
}

async function deleteSeance(id) {
    if (!confirm('Supprimer définitivement cette séance et ses réservations associées ?')) return;
    await sb.from('seances').delete().eq('id', id);
    await loadAllData();
}
