// =========================================================
// CONFIGURATION SUPABASE
// =========================================================
const SUPABASE_URL = 'https://tsvszkwrvempllfgbqpp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KnvrnprKiIvtoQmMJI9r5Q_dEAbOnZ-';
const ADMIN_PIN = '2026';
const SEAT_CHOICE_FEE = 3.00; // Supplément +3€ pour choisir sa place sur le plan

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// État global
let allSeances = [];
let allReservations = [];
let selectedSeance = null;
let creationMode = 'single';
let isAdminUnlocked = false;

// État du plan de salle
let seatSelectionMode = 'auto'; // 'auto' ou 'map'
let selectedSeats = []; // Liste d'objets { id, catIndex, catObj }

// Architecture du plan de l'Opéra de Vichy (par rangée et zone)
// catIndex : 0 = Carré Or, 1 = Catégorie 1, 2 = Catégorie 2, 3 = Catégorie 3
const OPERA_LAYOUT = [
    {
        section: 'ORCHESTRE',
        rows: [
            { label: 'A', seats: 12, catIndex: 0 },
            { label: 'B', seats: 14, catIndex: 0 },
            { label: 'C', seats: 14, catIndex: 0 },
            { label: 'D', seats: 16, catIndex: 1 },
            { label: 'E', seats: 16, catIndex: 1 },
            { label: 'F', seats: 16, catIndex: 1 }
        ]
    },
    {
        section: '1ER BALCON',
        rows: [
            { label: '1B-A', seats: 14, catIndex: 0 },
            { label: '1B-B', seats: 16, catIndex: 1 },
            { label: '1B-C', seats: 16, catIndex: 2 }
        ]
    },
    {
        section: '2E BALCON',
        rows: [
            { label: '2B-A', seats: 16, catIndex: 2 },
            { label: '2B-B', seats: 16, catIndex: 3 },
            { label: '2B-C', seats: 14, catIndex: 3 }
        ]
    }
];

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
        const { data: seances, error: errS } = await sb
            .from('seances')
            .select(`*, seance_categories(*)`)
            .order('date_heure', { ascending: true });

        if (errS) throw errS;
        allSeances = seances || [];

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
// AFFICHAGE PUBLIC (SANS PLACES RESTANTES)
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
                            : `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-or/15 text-orClair border border-or/30">Ouvert</span>`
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

// =========================================================
// MODALE RÉSERVATION & PLAN DE SALLE INTERACTIF
// =========================================================
function openBookingModal(seanceId) {
    selectedSeance = allSeances.find(s => s.id === seanceId);
    if (!selectedSeance) return;

    selectedSeats = [];
    document.getElementById('booking-step-form').classList.remove('hidden');
    document.getElementById('booking-step-success').classList.add('hidden');

    const d = new Date(selectedSeance.date_heure);
    document.getElementById('modal-seance-title').textContent = selectedSeance.titre_special;
    document.getElementById('modal-seance-date').textContent = d.toLocaleDateString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const cats = (selectedSeance.seance_categories || []).sort((a, b) => b.prix - a.prix);
    const container = document.getElementById('booking-categories-list');

    // Liste des catégories (sans afficher le nombre de places restantes)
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
                        <span class="text-xs text-ivoire/60">${c.zone} ${disabled ? '• Complet' : ''}</span>
                    </div>
                </div>
                <span class="font-bold text-or text-base">${Number(c.prix).toFixed(2)} €</span>
            </label>
        `;
    }).join('');

    const firstAvailable = container.querySelector('input[type="radio"]:not(:disabled)');
    if (firstAvailable) firstAvailable.checked = true;

    // Générer le plan de salle pour cette séance
    buildInteractiveSeatMap(cats);

    // Par défaut : Placement automatique
    setSeatSelectionMode('auto');
    document.getElementById('modal-booking').classList.remove('hidden');
    lucide.createIcons();
}

function setSeatSelectionMode(mode) {
    seatSelectionMode = mode;
    const btnAuto = document.getElementById('btn-mode-auto');
    const btnMap = document.getElementById('btn-mode-map');
    const zoneAuto = document.getElementById('zone-auto-mode');
    const zoneMap = document.getElementById('zone-map-mode');

    if (mode === 'auto') {
        btnAuto.className = 'p-3.5 rounded-2xl border-2 border-or bg-velours text-left transition';
        btnMap.className = 'p-3.5 rounded-2xl border border-or/30 bg-velours/50 hover:border-or/70 text-left transition';
        zoneAuto.classList.remove('hidden');
        zoneMap.classList.add('hidden');
    } else {
        btnMap.className = 'p-3.5 rounded-2xl border-2 border-or bg-velours text-left transition';
        btnAuto.className = 'p-3.5 rounded-2xl border border-or/30 bg-velours/50 hover:border-or/70 text-left transition';
        zoneMap.classList.remove('hidden');
        zoneAuto.classList.add('hidden');
    }
    updateBookingTotal();
}

function buildInteractiveSeatMap(cats) {
    // 1. Légende
    const legend = document.getElementById('map-legend');
    legend.innerHTML = cats.map(c => `
        <span class="flex items-center gap-1.5">
            <span class="w-3 h-3 rounded-sm inline-block" style="background:${c.couleur}"></span>
            <span class="text-ivoire font-medium">${c.nom}</span>
            <span class="text-orClair">(${Number(c.prix).toFixed(0)}€)</span>
        </span>
    `).join('') + `
        <span class="flex items-center gap-1.5 ml-2 pl-2 border-l border-or/20">
            <span class="w-3 h-3 rounded-sm inline-block bg-white/15 border border-white/20"></span>
            <span class="text-ivoire/50">Occupé</span>
        </span>
    `;

    // 2. Récupérer tous les fauteuils déjà réservés pour cette séance
    const occupiedSeats = new Set();
    allReservations
        .filter(r => r.seance_id === selectedSeance.id && Array.isArray(r.sieges))
        .forEach(r => r.sieges.forEach(s => occupiedSeats.add(s)));

    // 3. Construire les rangées de fauteuils
    const chart = document.getElementById('opera-seating-chart');
    chart.innerHTML = OPERA_LAYOUT.map(block => {
        const rowsHtml = block.rows.map(row => {
            // Associer la catégorie (ou la dernière disponible si moins de 4 catégories créées)
            const catObj = cats[Math.min(row.catIndex, cats.length - 1)];
            const isCatSoldOut = !catObj || catObj.places_restantes <= 0;

            let seatsHtml = '';
            for (let i = 1; i <= row.seats; i++) {
                // Allée centrale au milieu de chaque rangée
                if (i === Math.floor(row.seats / 2) + 1) {
                    seatsHtml += `<div class="w-4"></div>`;
                }
                const seatId = `${row.label}${i}`;
                const isTaken = occupiedSeats.has(seatId) || isCatSoldOut;

                if (isTaken) {
                    seatsHtml += `
                        <button type="button" disabled title="${seatId} — Indisponible"
                            class="seat-btn w-6 h-6 text-[9px] bg-white/10 text-white/25 border border-white/10 cursor-not-allowed flex items-center justify-center">
                            ✕
                        </button>
                    `;
                } else {
                    seatsHtml += `
                        <button type="button" 
                            data-seat="${seatId}"
                            data-cat-id="${catObj.id}"
                            onclick="toggleSeatSelection('${seatId}', '${catObj.id}')"
                            title="Fauteuil ${seatId} • ${catObj.nom} (${Number(catObj.prix).toFixed(0)}€ + 3€ choix)"
                            style="background-color: ${catObj.couleur}33; border: 1px solid ${catObj.couleur}; color: #FAF6EE;"
                            class="seat-btn w-6 h-6 text-[9px] font-semibold flex items-center justify-center">
                            ${i}
                        </button>
                    `;
                }
            }

            return `
                <div class="flex items-center gap-2">
                    <span class="w-9 text-right text-[10px] font-mono text-orClair/70">${row.label}</span>
                    <div class="flex items-center gap-1">${seatsHtml}</div>
                    <span class="w-9 text-left text-[10px] font-mono text-orClair/70">${row.label}</span>
                </div>
            `;
        }).join('');

        return `
            <div class="w-full flex flex-col items-center">
                <div class="text-[10px] uppercase tracking-[0.25em] text-or/80 mb-2 font-semibold">${block.section}</div>
                <div class="space-y-1.5 flex flex-col items-center">${rowsHtml}</div>
            </div>
        `;
    }).join('');

    updateSelectedSeatsUI();
}

function toggleSeatSelection(seatId, catId) {
    const existingIdx = selectedSeats.findIndex(s => s.id === seatId);
    const btn = document.querySelector(`button[data-seat="${seatId}"]`);

    if (existingIdx > -1) {
        selectedSeats.splice(existingIdx, 1);
        btn.classList.remove('seat-selected');
    } else {
        if (selectedSeats.length >= 10) {
            return alert('Vous pouvez sélectionner au maximum 10 fauteuils par commande.');
        }
        const catObj = selectedSeance.seance_categories.find(c => c.id === catId);
        // Vérifier qu'on ne dépasse pas le quota interne de la catégorie
        const sameCatCount = selectedSeats.filter(s => s.catId === catId).length;
        if (sameCatCount >= catObj.places_restantes) {
            return alert('Plus de disponibilité supplémentaire dans cette catégorie.');
        }

        selectedSeats.push({ id: seatId, catId, catObj });
        btn.classList.add('seat-selected');
    }

    updateSelectedSeatsUI();
    updateBookingTotal();
}

function updateSelectedSeatsUI() {
    const display = document.getElementById('selected-seats-display');
    if (selectedSeats.length === 0) {
        display.textContent = 'Aucun fauteuil sélectionné (cliquez sur le plan)';
    } else {
        display.innerHTML = selectedSeats
            .map(s => `<span class="inline-block bg-or/20 border border-or/50 text-orClair px-2 py-0.5 rounded mr-1.5 mb-1">${s.id} (${s.catObj.nom})</span>`)
            .join('');
    }
}

function updateBookingTotal() {
    const totalEl = document.getElementById('book-total-price');
    const badgeEl = document.getElementById('supplement-badge');

    if (seatSelectionMode === 'auto') {
        badgeEl.classList.add('hidden');
        const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
        const qtyInput = document.getElementById('book-qty');
        if (!selectedRadio) {
            totalEl.textContent = '0,00 €';
            return;
        }
        const prix = parseFloat(selectedRadio.dataset.prix);
        const max = parseInt(selectedRadio.dataset.max, 10);
        if (parseInt(qtyInput.value, 10) > max) qtyInput.value = max;

        const total = prix * (parseInt(qtyInput.value, 10) || 1);
        totalEl.textContent = total.toFixed(2).replace('.', ',') + ' €';
    } else {
        if (selectedSeats.length === 0) {
            badgeEl.classList.add('hidden');
            totalEl.textContent = '0,00 €';
            return;
        }
        badgeEl.classList.remove('hidden');
        const total = selectedSeats.reduce((sum, s) => sum + Number(s.catObj.prix) + SEAT_CHOICE_FEE, 0);
        totalEl.textContent = total.toFixed(2).replace('.', ',') + ' €';
    }
}

async function submitBooking(e) {
    e.preventDefault();
    const nom = document.getElementById('book-name').value.trim();
    const email = document.getElementById('book-email').value.trim();
    const btn = document.getElementById('btn-submit-booking');

    if (seatSelectionMode === 'auto') {
        const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
        if (!selectedRadio) return alert('Veuillez choisir une catégorie.');

        btn.disabled = true;
        btn.textContent = 'Réservation en cours...';

        const catId = selectedRadio.value;
        const qty = parseInt(document.getElementById('book-qty').value, 10);

        try {
            const { data, error } = await sb.rpc('reserver_billets', {
                p_seance_id: selectedSeance.id,
                p_categorie_id: catId,
                p_client_nom: nom,
                p_client_email: email,
                p_quantite: qty,
                p_sieges: [],
                p_supplement_unitaire: 0
            });

            if (error) throw error;

            const catObj = selectedSeance.seance_categories.find(c => c.id === catId);
            showBookingConfirmation(
                [data.reference],
                nom,
                `${catObj.nom} (${catObj.zone}) — Placement libre`,
                qty,
                data.montant_total
            );
            await loadAllData();
        } catch (err) {
            alert(err.message || 'Erreur lors de la réservation.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirmer la réservation';
        }
    } else {
        // Mode Plan de salle (+3€ par place)
        if (selectedSeats.length === 0) {
            return alert('Veuillez sélectionner au moins un fauteuil sur le plan de la salle.');
        }

        btn.disabled = true;
        btn.textContent = 'Réservation des fauteuils...';

        try {
            // Regrouper les fauteuils par catégorie pour décrémenter chaque quota proprement
            const byCat = {};
            selectedSeats.forEach(s => {
                if (!byCat[s.catId]) byCat[s.catId] = [];
                byCat[s.catId].push(s.id);
            });

            const refs = [];
            let grandTotal = 0;

            for (const [catId, seatIds] of Object.entries(byCat)) {
                const { data, error } = await sb.rpc('reserver_billets', {
                    p_seance_id: selectedSeance.id,
                    p_categorie_id: catId,
                    p_client_nom: nom,
                    p_client_email: email,
                    p_quantite: seatIds.length,
                    p_sieges: seatIds,
                    p_supplement_unitaire: SEAT_CHOICE_FEE
                });
                if (error) throw error;
                refs.push(data.reference);
                grandTotal += Number(data.montant_total);
            }

            const seatsSummary = selectedSeats.map(s => `${s.id} (${s.catObj.nom})`).join(', ');
            showBookingConfirmation(
                refs,
                nom,
                `Fauteuils numérotés : <strong>${seatsSummary}</strong>`,
                selectedSeats.length,
                grandTotal
            );
            await loadAllData();
        } catch (err) {
            alert(err.message || 'Erreur lors de la réservation des fauteuils.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirmer la réservation';
        }
    }
}

function showBookingConfirmation(refs, nom, placementHtml, qty, total) {
    document.getElementById('ticket-ref').textContent = refs.join(' / ');
    document.getElementById('ticket-details').innerHTML = `
        <div><strong>Titulaire :</strong> ${nom}</div>
        <div><strong>Date :</strong> ${new Date(selectedSeance.date_heure).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}</div>
        <div><strong>Placement :</strong> ${placementHtml}</div>
        <div><strong>Quantité :</strong> ${qty} billet(s) — <strong>${Number(total).toFixed(2)} €</strong></div>
    `;
    document.getElementById('booking-step-form').classList.add('hidden');
    document.getElementById('booking-step-success').classList.remove('hidden');
}

// =========================================================
// ESPACE GESTION (ADMIN)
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
        const { data: insertedSeances, error: errIns } = await sb
            .from('seances')
            .insert(seancesToCreate)
            .select();

        if (errIns) throw errIns;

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

    const tbody = document.getElementById('admin-reservations-body');
    tbody.innerHTML = allReservations.map(r => {
        const siegesInfo = (r.sieges && r.sieges.length > 0)
            ? `<span class="text-or font-semibold">[${r.sieges.join(', ')}]</span>`
            : `<span class="text-ivoire/45 italic">Placement libre</span>`;
        return `
            <tr class="hover:bg-white/5">
                <td class="p-4 font-mono text-xs text-or">${r.reference}</td>
                <td class="p-4">
                    <div class="font-semibold text-ivoire">${r.client_nom}</div>
                    <div class="text-xs text-ivoire/55">${r.client_email}</div>
                </td>
                <td class="p-4 text-xs">${r.seances ? new Date(r.seances.date_heure).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '-'}</td>
                <td class="p-4 text-xs">
                    <div>${r.seance_categories ? r.seance_categories.nom : '-'}</div>
                    <div class="mt-0.5">${siegesInfo}</div>
                </td>
                <td class="p-4 font-bold">${r.quantite}</td>
                <td class="p-4 font-bold text-emerald-400">${Number(r.montant_total).toFixed(2)} €</td>
            </tr>
        `;
    }).join('');

    lucide.createIcons();
}

async function deleteSeance(id) {
    if (!confirm('Supprimer définitivement cette séance et ses réservations associées ?')) return;
    await sb.from('seances').delete().eq('id', id);
    await loadAllData();
}
