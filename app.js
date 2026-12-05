// =========================================================
// CONFIGURATION SUPABASE
// =========================================================
const SUPABASE_URL = 'https://tsvszkwrvempllfgbqpp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KnvrnprKiIvtoQmMJI9r5Q_dEAbOnZ-';
const ADMIN_PIN = '2026';
const SEAT_CHOICE_FEE = 3.00;

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// État global
let allSeances = [];
let allReservations = [];
let allPromos = [];
let selectedSeance = null;
let creationMode = 'single';
let isAdminUnlocked = false;

// État du calendrier interactif
let currentCalYear = new Date().getFullYear();
let currentCalMonth = new Date().getMonth();
let selectedDateKey = null; // Format 'YYYY-MM-DD'
let displayLayout = 'calendar'; // 'calendar' ou 'agenda'

// État du placement, promo & billet courant pour PDF
let seatSelectionMode = 'auto';
let selectedSeats = [];
let activePromo = null;
let currentTicketData = null;

// Helper date locale YYYY-MM-DD (sans décalage fuseau horaire)
function toLocalDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// =========================================================
// INITIALISATION & ÉCOUTE DE LA FENÊTRE PLAN DE SALLE
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    lucide.createIcons();
    initDefaultCategoryRows();
    await loadAllData(true);
});

window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SEATS_SELECTED') {
        applySelectedSeatsFromMap(event.data.seanceId, event.data.seats);
    }
});

window.addEventListener('storage', (event) => {
    if (event.key === 'le7eciel_selected_seats' && event.newValue) {
        try {
            const payload = JSON.parse(event.newValue);
            applySelectedSeatsFromMap(payload.seanceId, payload.seats);
        } catch (e) {
            console.error(e);
        }
    }
});

function applySelectedSeatsFromMap(seanceId, seats) {
    if (!selectedSeance || selectedSeance.id !== seanceId) return;
    selectedSeats = seats || [];
    setSeatSelectionMode('map');
    updateSelectedSeatsUI();
    updateBookingTotal();
}

async function loadAllData(autoJumpToFirstSession = false) {
    try {
        const { data: seances, error: errS } = await sb
            .from('seances')
            .select(`*, seance_categories(*)`)
            .order('date_heure', { ascending: true });

        if (errS) throw errS;
        allSeances = seances || [];

        const { data: resas, error: errR } = await sb
            .from('reservations')
            .select(`*, seances(date_heure, titre_special), seance_categories(nom, zone)`)
            .order('created_at', { ascending: false });

        if (!errR) allReservations = resas || [];

        const { data: promos, error: errP } = await sb
            .from('promo_codes')
            .select('*')
            .order('created_at', { ascending: false });

        if (!errP) allPromos = promos || [];

        // Au premier chargement, positionner le calendrier sur la prochaine séance à venir
        if (autoJumpToFirstSession && allSeances.length > 0) {
            const now = new Date();
            const upcoming = allSeances.find(s => new Date(s.date_heure) >= now) || allSeances[0];
            const d = new Date(upcoming.date_heure);
            currentCalYear = d.getFullYear();
            currentCalMonth = d.getMonth();
            selectedDateKey = toLocalDateKey(d);
        }

        renderCalendarAndSessions();
        renderAdminDashboard();
    } catch (e) {
        console.error('Erreur Supabase:', e);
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
        btnPub.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-medium bg-or/20 text-orClair border border-or/40 transition';
        btnAdm.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-medium text-ivoire/75 hover:text-orClair border border-transparent hover:border-or/30 flex items-center gap-1.5 transition';
    } else {
        btnAdm.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-medium bg-or/20 text-orClair border border-or/40 flex items-center gap-1.5 transition';
        btnPub.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-medium text-ivoire/75 hover:text-orClair border border-transparent hover:border-or/30 transition';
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
// CALENDRIER INTERACTIF & AGENDA DU MOIS
// =========================================================
function setDisplayLayout(layout) {
    displayLayout = layout;
    document.getElementById('layout-calendar-view').classList.toggle('hidden', layout !== 'calendar');
    document.getElementById('layout-agenda-view').classList.toggle('hidden', layout !== 'agenda');

    document.getElementById('btn-layout-calendar').className = layout === 'calendar'
        ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-or text-velours flex items-center gap-1.5 transition'
        : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold text-ivoire/75 hover:text-ivoire flex items-center gap-1.5 transition';

    document.getElementById('btn-layout-agenda').className = layout === 'agenda'
        ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-or text-velours flex items-center gap-1.5 transition'
        : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold text-ivoire/75 hover:text-ivoire flex items-center gap-1.5 transition';

    renderCalendarAndSessions();
}

function changeCalendarMonth(delta) {
    currentCalMonth += delta;
    if (currentCalMonth > 11) {
        currentCalMonth = 0;
        currentCalYear++;
    } else if (currentCalMonth < 0) {
        currentCalMonth = 11;
        currentCalYear--;
    }

    // Sélectionner automatiquement le premier jour avec séance de ce nouveau mois
    const monthPrefix = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}`;
    const firstInMonth = allSeances.find(s => toLocalDateKey(new Date(s.date_heure)).startsWith(monthPrefix));
    selectedDateKey = firstInMonth ? toLocalDateKey(new Date(firstInMonth.date_heure)) : `${monthPrefix}-01`;

    renderCalendarAndSessions();
}

function selectCalendarDay(dateKey) {
    selectedDateKey = dateKey;
    renderCalendarAndSessions();
}

function renderCalendarAndSessions() {
    // Regrouper toutes les séances par date 'YYYY-MM-DD'
    const sessionsByDate = new Map();
    allSeances.forEach(s => {
        const key = toLocalDateKey(new Date(s.date_heure));
        if (!sessionsByDate.has(key)) sessionsByDate.set(key, []);
        sessionsByDate.get(key).push(s);
    });

    const monthDate = new Date(currentCalYear, currentCalMonth, 1);
    const monthLabel = monthDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    document.getElementById('calendar-month-title').textContent = monthLabel;
    document.getElementById('agenda-month-title').textContent = monthLabel;

    // Compter les séances du mois affiché
    const monthPrefix = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}`;
    const monthSeances = allSeances.filter(s => toLocalDateKey(new Date(s.date_heure)).startsWith(monthPrefix));
    document.getElementById('calendar-month-count').textContent =
        monthSeances.length > 0
            ? `${monthSeances.length} représentation${monthSeances.length > 1 ? 's' : ''} ce mois-ci`
            : 'Aucune représentation programmée ce mois-ci';

    // Calculer les cases du calendrier (Lundi = 0 ... Dimanche = 6)
    const firstDayWeekday = (monthDate.getDay() + 6) % 7;
    const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();

    const grid = document.getElementById('calendar-days-grid');
    let cellsHtml = '';

    // Cases vides avant le 1er du mois
    for (let i = 0; i < firstDayWeekday; i++) {
        cellsHtml += `<div class="h-14 sm:h-16 rounded-xl bg-white/[0.02]"></div>`;
    }

    // Jours du mois
    for (let day = 1; day <= daysInMonth; day++) {
        const key = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const daySeances = sessionsByDate.get(key) || [];
        const hasSessions = daySeances.length > 0;
        const isSelected = selectedDateKey === key;

        // Vérifier si toutes les séances du jour sont complètes
        const allSoldOut = hasSessions && daySeances.every(s => {
            const rem = (s.seance_categories || []).reduce((acc, c) => acc + c.places_restantes, 0);
            return s.statut === 'complet' || rem === 0;
        });

        let baseClasses = 'h-14 sm:h-16 rounded-xl p-1.5 sm:p-2 flex flex-col justify-between transition relative text-left ';
        if (isSelected) {
            baseClasses += 'bg-gradient-to-br from-[#D4AF37] to-[#B58E22] text-velours font-bold ring-2 ring-orClair shadow-lg cursor-pointer';
        } else if (hasSessions) {
            baseClasses += 'bg-veloursClair border border-or/45 hover:border-or text-ivoire cursor-pointer';
        } else {
            baseClasses += 'bg-white/[0.03] border border-transparent text-ivoire/30 cursor-default';
        }

        const badgeHtml = hasSessions
            ? (allSoldOut
                ? `<span class="text-[9px] uppercase font-bold ${isSelected ? 'text-velours' : 'text-red-400'}">Complet</span>`
                : `<div class="flex items-center gap-1">
                    <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-velours' : 'bg-or'}"></span>
                    <span class="text-[10px] font-semibold ${isSelected ? 'text-velours' : 'text-orClair'}">${daySeances.length} séance${daySeances.length > 1 ? 's' : ''}</span>
                   </div>`)
            : `<span class="text-[9px] opacity-40 hidden sm:inline">Relâche</span>`;

        cellsHtml += `
            <button type="button" onclick="selectCalendarDay('${key}')" class="${baseClasses}">
                <span class="text-xs sm:text-sm leading-none">${day}</span>
                <div>${badgeHtml}</div>
            </button>
        `;
    }

    grid.innerHTML = cellsHtml;

    // Mettre à jour le panneau de droite (Séances du jour sélectionné)
    renderSelectedDayPanel(sessionsByDate);

    // Mettre à jour aussi la vue Agenda compacte du mois
    renderMonthAgendaView(monthSeances);

    lucide.createIcons();
}

function renderSelectedDayPanel(sessionsByDate) {
    const panel = document.getElementById('day-sessions-panel');
    if (!selectedDateKey) {
        panel.innerHTML = `<p class="text-sm text-ivoire/60">Sélectionnez une date dans le calendrier.</p>`;
        return;
    }

    const [y, m, d] = selectedDateKey.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const formattedDay = dateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const daySeances = sessionsByDate.get(selectedDateKey) || [];

    if (daySeances.length === 0) {
        panel.innerHTML = `
            <div class="border-b border-or/20 pb-4 mb-5">
                <span class="text-[11px] uppercase tracking-widest text-or">Date sélectionnée</span>
                <h3 class="font-theatre text-2xl font-bold text-ivoire capitalize mt-0.5">${formattedDay}</h3>
            </div>
            <div class="text-center py-10 px-4 bg-velours/60 rounded-2xl border border-or/15">
                <i data-lucide="moon" class="w-8 h-8 text-or/50 mx-auto mb-2.5"></i>
                <p class="font-theatre text-xl text-orClair">Relâche à l'Opéra de Vichy</p>
                <p class="text-xs text-ivoire/60 mt-1">Aucune représentation n'est programmée ce jour-là. Cliquez sur une date avec une pastille dorée dans le calendrier.</p>
            </div>
        `;
        return;
    }

    panel.innerHTML = `
        <div class="border-b border-or/20 pb-4 mb-5">
            <span class="text-[11px] uppercase tracking-widest text-or font-semibold">Étape 2 • Choisissez votre horaire</span>
            <h3 class="font-theatre text-2xl sm:text-3xl font-bold text-ivoire capitalize mt-0.5">${formattedDay}</h3>
        </div>

        <div class="space-y-4">
            ${daySeances.map(s => {
                const dt = new Date(s.date_heure);
                const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                const hourNum = dt.getHours();
                const momentLabel = hourNum < 18 ? 'Matinée' : 'Soirée';

                const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
                const totalRestantes = cats.reduce((acc, c) => acc + c.places_restantes, 0);
                const minPrix = cats.length ? Math.min(...cats.map(c => Number(c.prix))) : 0;
                const isSoldOut = s.statut === 'complet' || totalRestantes === 0;

                return `
                    <div class="bg-velours border border-or/35 rounded-2xl p-5 hover:border-or transition">
                        <div class="flex items-center justify-between gap-2 mb-3">
                            <div class="flex items-center gap-2.5">
                                <span class="px-3 py-1 rounded-lg bg-or/20 border border-or/40 text-orClair font-bold text-base flex items-center gap-1.5">
                                    <i data-lucide="clock" class="w-4 h-4 text-or"></i>
                                    ${timeStr}
                                </span>
                                <div>
                                    <span class="text-xs font-bold text-ivoire block">${momentLabel}</span>
                                    <span class="text-[11px] text-or">${s.titre_special}</span>
                                </div>
                            </div>
                            ${isSoldOut
                                ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">COMPLET</span>`
                                : `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">Disponible</span>`
                            }
                        </div>

                        <!-- Grille des tarifs de cette séance -->
                        <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-or/15 pt-3 mb-4 text-xs">
                            ${cats.map(c => `
                                <div class="flex items-center justify-between">
                                    <span class="flex items-center gap-1.5 text-ivoire/80 truncate">
                                        <span class="w-2 h-2 rounded-full shrink-0" style="background:${c.couleur}"></span>
                                        <span class="truncate">${c.nom}</span>
                                    </span>
                                    <span class="font-semibold text-orClair ml-1">${Number(c.prix).toFixed(0)} €</span>
                                </div>
                            `).join('')}
                        </div>

                        <div class="flex items-center justify-between pt-3 border-t border-or/15">
                            <div>
                                <span class="text-[10px] uppercase tracking-wider text-ivoire/50 block">À partir de</span>
                                <span class="text-lg font-bold text-or">${minPrix} €</span>
                            </div>
                            <button 
                                onclick="openBookingModal('${s.id}')" 
                                ${isSoldOut ? 'disabled' : ''}
                                class="${isSoldOut ? 'bg-white/10 text-white/40 cursor-not-allowed' : 'btn-gold'} px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-1.5">
                                <i data-lucide="ticket" class="w-4 h-4"></i>
                                ${isSoldOut ? 'Complet' : 'Réserver cette séance'}
                            </button>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function renderMonthAgendaView(monthSeances) {
    const container = document.getElementById('agenda-list-container');
    if (monthSeances.length === 0) {
        container.innerHTML = `
            <div class="text-center py-12 bg-veloursClair/40 art-nouveau-border rounded-2xl">
                <p class="font-theatre text-xl text-orClair">Aucune représentation sur ce mois.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = monthSeances.map(s => {
        const d = new Date(s.date_heure);
        const dateStr = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
        const timeStr = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
        const totalRestantes = cats.reduce((acc, c) => acc + c.places_restantes, 0);
        const minPrix = cats.length ? Math.min(...cats.map(c => Number(c.prix))) : 0;
        const isSoldOut = s.statut === 'complet' || totalRestantes === 0;

        return `
            <div class="bg-veloursCard/90 art-nouveau-border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-or/60 transition">
                <div class="flex items-center gap-4">
                    <div class="w-14 h-14 rounded-2xl bg-velours border border-or/40 flex flex-col items-center justify-center shrink-0">
                        <span class="text-lg font-bold text-or leading-none">${d.getDate()}</span>
                        <span class="text-[10px] uppercase text-orClair mt-1">${d.toLocaleDateString('fr-FR', { month: 'short' })}</span>
                    </div>
                    <div>
                        <div class="flex flex-wrap items-center gap-2">
                            <h4 class="font-theatre text-xl font-bold text-ivoire capitalize">${dateStr}</h4>
                            <span class="px-2.5 py-0.5 rounded-md bg-or/20 text-orClair font-bold text-xs">${timeStr}</span>
                        </div>
                        <p class="text-xs text-ivoire/60 mt-0.5">${s.titre_special} • Dès <strong class="text-or">${minPrix} €</strong></p>
                    </div>
                </div>

                <button 
                    onclick="openBookingModal('${s.id}')" 
                    ${isSoldOut ? 'disabled' : ''}
                    class="${isSoldOut ? 'bg-white/10 text-white/40 cursor-not-allowed' : 'btn-gold'} px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider shrink-0 self-end sm:self-center">
                    ${isSoldOut ? 'Complet' : 'Réserver'}
                </button>
            </div>
        `;
    }).join('');
}

// =========================================================
// MODALE RÉSERVATION, CODES PROMO & E-BILLET PDF
// =========================================================
function openBookingModal(seanceId) {
    selectedSeance = allSeances.find(s => s.id === seanceId);
    if (!selectedSeance) return;

    selectedSeats = [];
    activePromo = null;
    document.getElementById('book-promo-input').value = '';
    document.getElementById('promo-feedback').classList.add('hidden');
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
                <div class="flex items-center gap-3 min-w-0">
                    <input type="radio" name="book-cat" value="${c.id}" data-prix="${c.prix}" data-max="${c.places_restantes}" ${disabled ? 'disabled' : (idx === 0 ? 'checked' : '')} onchange="updateBookingTotal()" class="accent-or w-4 h-4 shrink-0">
                    <div class="truncate">
                        <span class="font-semibold text-sm text-ivoire flex items-center gap-2">
                            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${c.couleur}"></span>
                            <span class="truncate">${c.nom}</span>
                        </span>
                        <span class="text-xs text-ivoire/60 block truncate">${c.zone} ${disabled ? '• Complet' : ''}</span>
                    </div>
                </div>
                <span class="font-bold text-or text-base shrink-0 ml-2">${Number(c.prix).toFixed(2)} €</span>
            </label>
        `;
    }).join('');

    const firstAvailable = container.querySelector('input[type="radio"]:not(:disabled)');
    if (firstAvailable) firstAvailable.checked = true;

    setSeatSelectionMode('auto');
    document.getElementById('modal-booking').classList.remove('hidden');
    lucide.createIcons();
}

function openExternalSeatMap() {
    if (!selectedSeance) return;
    setSeatSelectionMode('map');

    localStorage.setItem('le7eciel_current_draft', JSON.stringify({
        seanceId: selectedSeance.id,
        seats: selectedSeats
    }));

    const url = `plan-salle.html?seance=${encodeURIComponent(selectedSeance.id)}`;
    const width = Math.min(1280, window.screen.availWidth - 40);
    const height = Math.min(860, window.screen.availHeight - 40);
    const left = Math.round((window.screen.availWidth - width) / 2);
    const top = Math.round((window.screen.availHeight - height) / 2);

    const popup = window.open(
        url,
        'PlanSalleOperaVichy',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup) window.open(url, '_blank');
}

function setSeatSelectionMode(mode) {
    seatSelectionMode = mode;
    const btnAuto = document.getElementById('btn-mode-auto');
    const btnMap = document.getElementById('btn-mode-map');
    const zoneAuto = document.getElementById('zone-auto-mode');
    const zoneMap = document.getElementById('zone-map-mode');

    if (mode === 'auto') {
        btnAuto.className = 'p-3.5 rounded-2xl border-2 border-or bg-velours text-left transition';
        btnMap.className = 'p-3.5 rounded-2xl border border-or/30 bg-velours/60 hover:border-or text-left transition group';
        zoneAuto.classList.remove('hidden');
        zoneMap.classList.add('hidden');
    } else {
        btnMap.className = 'p-3.5 rounded-2xl border-2 border-or bg-velours text-left transition group';
        btnAuto.className = 'p-3.5 rounded-2xl border border-or/30 bg-velours/60 hover:border-or text-left transition';
        zoneMap.classList.remove('hidden');
        zoneAuto.classList.add('hidden');
        updateSelectedSeatsUI();
    }
    updateBookingTotal();
}

function updateSelectedSeatsUI() {
    const display = document.getElementById('selected-seats-display');
    if (selectedSeats.length === 0) {
        display.innerHTML = `<span class="text-ivoire/60 italic text-xs">Aucun fauteuil validé pour l'instant. Cliquez sur « Modifier sur le plan » pour choisir vos places.</span>`;
    } else {
        display.innerHTML = `<div class="flex flex-wrap gap-1.5 mt-1">` + selectedSeats
            .map(s => `<span class="inline-flex items-center gap-1.5 bg-or/20 border border-or/50 text-orClair px-2.5 py-1 rounded-lg text-xs font-semibold">
                <span class="w-2 h-2 rounded-full" style="background:${s.catObj.couleur}"></span>
                ${s.zoneLabel} • <strong>${s.id}</strong> (${s.catObj.nom} - ${Number(s.catObj.prix).toFixed(0)}€ + 3€)
            </span>`)
            .join('') + `</div>`;
    }
    lucide.createIcons();
}

function applyPromoCodePreview() {
    const codeInput = document.getElementById('book-promo-input').value.trim().toUpperCase();
    const feedback = document.getElementById('promo-feedback');

    if (!codeInput) {
        activePromo = null;
        feedback.classList.add('hidden');
        updateBookingTotal();
        return;
    }

    const found = allPromos.find(p => p.code.toUpperCase() === codeInput && p.actif && p.utilisations_actuelles < p.utilisations_max);
    feedback.classList.remove('hidden');

    if (!found) {
        activePromo = null;
        feedback.className = 'text-xs mt-1.5 text-red-400';
        feedback.textContent = 'Code promo invalide ou expiré.';
    } else {
        activePromo = found;
        const label = found.type_remise === 'pourcentage' ? `-${found.valeur}%` : `-${found.valeur} €`;
        feedback.className = 'text-xs mt-1.5 text-emerald-400 font-semibold';
        feedback.textContent = `Code ${found.code} appliqué (${label} sur votre commande) !`;
    }
    updateBookingTotal();
}

function updateBookingTotal() {
    const totalEl = document.getElementById('book-total-price');
    const badgeEl = document.getElementById('supplement-badge');
    const discountTag = document.getElementById('book-discount-tag');

    let subTotal = 0;

    if (seatSelectionMode === 'auto') {
        badgeEl.classList.add('hidden');
        const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
        const qtyInput = document.getElementById('book-qty');
        if (!selectedRadio) {
            totalEl.textContent = '0,00 €';
            discountTag.classList.add('hidden');
            return;
        }
        const prix = parseFloat(selectedRadio.dataset.prix);
        const max = parseInt(selectedRadio.dataset.max, 10);
        if (parseInt(qtyInput.value, 10) > max) qtyInput.value = max;
        subTotal = prix * (parseInt(qtyInput.value, 10) || 1);
    } else {
        if (selectedSeats.length === 0) {
            badgeEl.classList.add('hidden');
            discountTag.classList.add('hidden');
            totalEl.textContent = '0,00 €';
            return;
        }
        badgeEl.classList.remove('hidden');
        subTotal = selectedSeats.reduce((sum, s) => sum + Number(s.catObj.prix) + SEAT_CHOICE_FEE, 0);
    }

    let discount = 0;
    if (activePromo && subTotal > 0) {
        discount = activePromo.type_remise === 'pourcentage'
            ? (subTotal * Number(activePromo.valeur) / 100)
            : Math.min(subTotal, Number(activePromo.valeur));
        discountTag.classList.remove('hidden');
        discountTag.textContent = `(Remise -${discount.toFixed(2).replace('.', ',')} €)`;
    } else {
        discountTag.classList.add('hidden');
    }

    const finalTotal = Math.max(0, subTotal - discount);
    totalEl.textContent = finalTotal.toFixed(2).replace('.', ',') + ' €';
}

async function submitBooking(e) {
    e.preventDefault();
    const nom = document.getElementById('book-name').value.trim();
    const email = document.getElementById('book-email').value.trim();
    const promoCodeStr = activePromo ? activePromo.code : null;
    const btn = document.getElementById('btn-submit-booking');

    if (seatSelectionMode === 'auto') {
        const selectedRadio = document.querySelector('input[name="book-cat"]:checked');
        if (!selectedRadio) return alert('Veuillez choisir une catégorie.');

        btn.disabled = true;
        btn.textContent = 'Émission du E-Billet...';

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
                p_supplement_unitaire: 0,
                p_code_promo: promoCodeStr
            });

            if (error) throw error;

            const catObj = selectedSeance.seance_categories.find(c => c.id === catId);
            showBookingConfirmation({
                reference: data.reference,
                nom,
                dateIso: selectedSeance.date_heure,
                titreSeance: selectedSeance.titre_special,
                categorieLabel: `${catObj.nom} (${catObj.zone})`,
                placementTexte: 'Placement libre en salle',
                qty,
                total: data.montant_total
            });
            await loadAllData(false);
        } catch (err) {
            alert(err.message || 'Erreur lors de la réservation.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirmer la réservation';
        }
    } else {
        if (selectedSeats.length === 0) {
            return alert('Veuillez sélectionner au moins un fauteuil sur le plan de salle.');
        }

        btn.disabled = true;
        btn.textContent = 'Émission des E-Billets...';

        try {
            const byCat = {};
            selectedSeats.forEach(s => {
                if (!byCat[s.catId]) byCat[s.catId] = [];
                byCat[s.catId].push(s.id);
            });

            const refs = [];
            let grandTotal = 0;
            let promoUsed = false;

            for (const [catId, seatIds] of Object.entries(byCat)) {
                const { data, error } = await sb.rpc('reserver_billets', {
                    p_seance_id: selectedSeance.id,
                    p_categorie_id: catId,
                    p_client_nom: nom,
                    p_client_email: email,
                    p_quantite: seatIds.length,
                    p_sieges: seatIds,
                    p_supplement_unitaire: SEAT_CHOICE_FEE,
                    p_code_promo: !promoUsed ? promoCodeStr : null
                });
                if (error) throw error;
                if (promoCodeStr) promoUsed = true;
                refs.push(data.reference);
                grandTotal += Number(data.montant_total);
            }

            const uniqueCats = [...new Set(selectedSeats.map(s => s.catObj.nom))].join(' / ');
            const seatsSummary = selectedSeats.map(s => `${s.id} (${s.zoneLabel})`).join(', ');

            showBookingConfirmation({
                reference: refs.join(' / '),
                nom,
                dateIso: selectedSeance.date_heure,
                titreSeance: selectedSeance.titre_special,
                categorieLabel: uniqueCats,
                placementTexte: `Fauteuils : ${seatsSummary}`,
                qty: selectedSeats.length,
                total: grandTotal
            });
            await loadAllData(false);
        } catch (err) {
            alert(err.message || 'Erreur lors de la réservation des fauteuils.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirmer la réservation';
        }
    }
}

function showBookingConfirmation(ticketObj) {
    currentTicketData = ticketObj;

    document.getElementById('ticket-ref').textContent = ticketObj.reference;
    document.getElementById('ticket-details').innerHTML = `
        <div><span class="text-orClair/60 text-[11px] uppercase tracking-wider block">Spectateur</span><strong class="text-ivoire text-base">${ticketObj.nom}</strong></div>
        <div><span class="text-orClair/60 text-[11px] uppercase tracking-wider block">Représentation</span><strong class="text-ivoire capitalize">${new Date(ticketObj.dateIso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</strong></div>
        <div><span class="text-orClair/60 text-[11px] uppercase tracking-wider block">Catégorie & Placement</span><strong class="text-or">${ticketObj.categorieLabel}</strong><span class="block text-xs text-ivoire/85 mt-0.5">${ticketObj.placementTexte}</span></div>
        <div><span class="text-orClair/60 text-[11px] uppercase tracking-wider block">Validité</span><strong class="text-ivoire">${ticketObj.qty} entrée(s)</strong> — <span class="text-or font-bold">${Number(ticketObj.total).toFixed(2)} € TTC</span></div>
    `;

    const canvas = document.getElementById('ticket-qr-canvas');
    new QRious({
        element: canvas,
        value: `OPERA-VICHY|LE7ECIEL|${ticketObj.reference}|${ticketObj.nom}|QTE:${ticketObj.qty}`,
        size: 110,
        background: '#ffffff',
        foreground: '#160409',
        level: 'H'
    });

    document.getElementById('booking-step-form').classList.add('hidden');
    document.getElementById('booking-step-success').classList.remove('hidden');
    lucide.createIcons();
}

// =========================================================
// GÉNÉRATION D'UN VRAI E-BILLET PDF (1 SEULE PAGE COULEUR)
// =========================================================
function downloadTicketPDF() {
    if (!currentTicketData) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const cleanText = (str) => String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const t = currentTicketData;
    const dateFormatted = new Date(t.dateIso).toLocaleString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    doc.setFillColor(250, 246, 238);
    doc.rect(0, 0, 210, 297, 'F');

    doc.setFillColor(24, 5, 10);
    doc.roundedRect(15, 18, 180, 118, 5, 5, 'F');

    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(1.2);
    doc.roundedRect(15, 18, 180, 118, 5, 5, 'S');
    doc.setLineWidth(0.3);
    doc.roundedRect(18, 21, 174, 112, 3, 3, 'S');

    doc.setFillColor(212, 175, 55);
    doc.rect(18, 21, 174, 22, 'F');

    doc.setTextColor(24, 5, 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('LE 7EME CIEL', 24, 32);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('LA GRANDE COMEDIE MUSICALE  |  OPERA DE VICHY', 24, 38.5);

    doc.setFillColor(24, 5, 10);
    doc.roundedRect(138, 25, 48, 13, 3, 3, 'F');
    doc.setTextColor(243, 229, 171);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(cleanText(t.reference), 162, 33.2, { align: 'center' });

    doc.setTextColor(212, 175, 55);
    doc.setFontSize(8);
    doc.text('SPECTATEUR', 24, 54);
    doc.setTextColor(250, 246, 238);
    doc.setFontSize(13);
    doc.text(cleanText(t.nom).toUpperCase(), 24, 60.5);

    doc.setTextColor(212, 175, 55);
    doc.setFontSize(8);
    doc.text('DATE & HEURE DE REPRESENTATION', 24, 71);
    doc.setTextColor(250, 246, 238);
    doc.setFontSize(11);
    doc.text(cleanText(dateFormatted).toUpperCase(), 24, 77);

    doc.setTextColor(212, 175, 55);
    doc.setFontSize(8);
    doc.text('CATEGORIE & PLACEMENT', 24, 88);
    doc.setTextColor(243, 229, 171);
    doc.setFontSize(11);
    doc.text(cleanText(t.categorieLabel), 24, 94);

    doc.setTextColor(250, 246, 238);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    const placementLines = doc.splitTextToSize(cleanText(t.placementTexte), 110);
    doc.text(placementLines, 24, 100);

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(142, 48, 42, 42, 3, 3, 'F');

    const qrCanvas = document.getElementById('ticket-qr-canvas');
    if (qrCanvas) {
        doc.addImage(qrCanvas.toDataURL('image/png'), 'PNG', 145, 51, 36, 36);
    }

    doc.setTextColor(243, 229, 171);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('SCAN ENTREE SALLE', 163, 96, { align: 'center' });

    doc.setTextColor(212, 175, 55);
    doc.setFontSize(10);
    doc.text(`${t.qty} BILLET(S) - ${Number(t.total).toFixed(2)} EUR`, 163, 104, { align: 'center' });

    doc.setDrawColor(212, 175, 55);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(18, 116, 192, 116);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(243, 229, 171);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('OPERA DE VICHY - 1 Rue du Casino, 03200 Vichy', 24, 124.5);
    doc.text('Ouverture des portes 45 min avant le spectacle', 186, 124.5, { align: 'right' });

    doc.setDrawColor(180, 150, 90);
    doc.setLineWidth(0.4);
    doc.roundedRect(15, 146, 180, 42, 3, 3, 'S');

    doc.setTextColor(40, 8, 17);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('INFORMATIONS PRATIQUES & CONDITIONS D ACCES', 22, 155);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(70, 50, 55);
    doc.text('- Ce E-Billet est personnel et muni d un QR Code unique controle a l entree de l Opera de Vichy.', 22, 163);
    doc.text('- Vous pouvez presenter ce document imprime ou directement sur l ecran de votre smartphone.', 22, 169.5);
    doc.text('- Tout retardataire ne pourra acceder a la salle qu a l entracte ou selon les consignes du personnel.', 22, 176);
    doc.text('- Spectacle : ' + cleanText(t.titreSeance), 22, 182.5);

    const safeRef = cleanText(t.reference).replace(/[^a-zA-Z0-9-]/g, '_');
    doc.save(`E-Billet-Le7emeCiel-${safeRef}.pdf`);
}

// =========================================================
// ESPACE SPECTATEUR : RETROUVER MES BILLETS
// =========================================================
function openMyTicketsModal() {
    document.getElementById('search-ticket-query').value = '';
    document.getElementById('mytickets-results').innerHTML = '';
    document.getElementById('modal-mytickets').classList.remove('hidden');
}

function searchMyTickets(e) {
    e.preventDefault();
    const q = document.getElementById('search-ticket-query').value.trim().toLowerCase();
    const resultsEl = document.getElementById('mytickets-results');

    const matches = allReservations.filter(r =>
        r.reference.toLowerCase() === q || r.client_email.toLowerCase() === q
    );

    if (matches.length === 0) {
        resultsEl.innerHTML = `<p class="text-sm text-red-300 text-center py-4">Aucune réservation trouvée pour cette référence ou cet e-mail.</p>`;
        return;
    }

    resultsEl.innerHTML = matches.map(r => {
        const siegesStr = (r.sieges && r.sieges.length > 0)
            ? `Fauteuils : <strong>${r.sieges.join(', ')}</strong>`
            : `${r.seance_categories ? r.seance_categories.nom : ''} — Placement libre`;
        const dateStr = r.seances ? r.seances.date_heure : new Date().toISOString();

        return `
            <div class="bg-velours border border-or/35 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="text-xs space-y-1">
                    <span class="font-mono font-bold text-or">${r.reference}</span>
                    <div class="font-bold text-sm text-ivoire">${r.client_nom} (${r.quantite} billet(s))</div>
                    <div class="text-ivoire/70 capitalize">${new Date(dateStr).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}</div>
                    <div class="text-orClair">${siegesStr}</div>
                </div>
                <button onclick="reopenTicketPdf('${r.id}')" class="btn-gold px-4 py-2 rounded-xl font-bold text-xs shrink-0">
                    Voir & Télécharger PDF
                </button>
            </div>
        `;
    }).join('');
}

function reopenTicketPdf(resId) {
    const r = allReservations.find(item => item.id === resId);
    if (!r) return;
    closeModal('modal-mytickets');

    const placementTexte = (r.sieges && r.sieges.length > 0)
        ? `Fauteuils : ${r.sieges.join(', ')}`
        : 'Placement libre en salle';

    showBookingConfirmation({
        reference: r.reference,
        nom: r.client_nom,
        dateIso: r.seances ? r.seances.date_heure : new Date().toISOString(),
        titreSeance: r.seances ? r.seances.titre_special : 'Représentation Officielle',
        categorieLabel: r.seance_categories ? `${r.seance_categories.nom} (${r.seance_categories.zone})` : 'Billet Standard',
        placementTexte: placementTexte,
        qty: r.quantite,
        total: r.montant_total
    });
    document.getElementById('modal-booking').classList.remove('hidden');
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
        { nom: 'Carré Or', zone: 'Orchestre Central & Loges d’Honneur', prix: 75, quota: 120, couleur: '#D4AF37' },
        { nom: 'Catégorie 1', zone: 'Orchestre & 1er Balcon', prix: 58, quota: 250, couleur: '#E57373' },
        { nom: 'Catégorie 2', zone: '1er & 2e Balcon', prix: 42, quota: 300, couleur: '#64B5F6' },
        { nom: 'Catégorie 3', zone: '2e Balcon & Corbeilles', prix: 28, quota: 180, couleur: '#81C784' }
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
        await loadAllData(true);
        alert(`${insertedSeances.length} séance(s) créée(s) avec succès !`);
    } catch (err) {
        alert('Erreur création : ' + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = 'Générer & Publier';
    }
}

async function createPromoCode(e) {
    e.preventDefault();
    const code = document.getElementById('promo-new-code').value.trim().toUpperCase();
    const type_remise = document.getElementById('promo-new-type').value;
    const valeur = parseFloat(document.getElementById('promo-new-val').value);
    const utilisations_max = parseInt(document.getElementById('promo-new-max').value, 10);

    const { error } = await sb.from('promo_codes').insert([{
        code, type_remise, valeur, utilisations_max
    }]);

    if (error) return alert('Erreur : ' + error.message);
    e.target.reset();
    await loadAllData(false);
}

async function deletePromoCode(id) {
    await sb.from('promo_codes').delete().eq('id', id);
    await loadAllData(false);
}

function switchAdminTab(tab) {
    ['seances', 'reservations', 'promos'].forEach(t => {
        document.getElementById(`admin-tab-${t}`).classList.toggle('hidden', t !== tab);
        document.getElementById(`tab-btn-${t}`).className = t === tab
            ? 'pb-3 px-2 text-sm font-semibold border-b-2 border-or text-orClair'
            : 'pb-3 px-2 text-sm font-semibold border-b-2 border-transparent text-ivoire/60 hover:text-ivoire';
    });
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
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="font-bold text-ivoire capitalize">${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                            <span class="text-xs px-2 py-0.5 rounded bg-or/20 text-orClair">${s.titre_special}</span>
                        </div>
                        <div class="flex flex-wrap gap-2.5 mt-2.5">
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
        const promoBadge = r.code_promo
            ? `<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">${r.code_promo}</span>`
            : '';
        return `
            <tr class="hover:bg-white/5">
                <td class="p-4 font-mono text-xs text-or">${r.reference}${promoBadge}</td>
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

    const promosList = document.getElementById('admin-promos-list');
    promosList.innerHTML = allPromos.map(p => `
        <div class="bg-veloursClair/80 art-nouveau-border rounded-2xl p-4 flex items-center justify-between">
            <div>
                <span class="font-mono font-bold text-base text-or">${p.code}</span>
                <span class="block text-xs text-ivoire/80 mt-0.5">Remise : <strong>${p.type_remise === 'pourcentage' ? `-${p.valeur}%` : `-${p.valeur} €`}</strong></span>
                <span class="block text-[11px] text-ivoire/50 mt-0.5">Utilisé ${p.utilisations_actuelles} / ${p.utilisations_max} fois</span>
            </div>
            <button onclick="deletePromoCode('${p.id}')" class="text-red-400 hover:text-red-300 p-2">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
        </div>
    `).join('');

    lucide.createIcons();
}

async function deleteSeance(id) {
    if (!confirm('Supprimer définitivement cette séance et ses réservations associées ?')) return;
    await sb.from('seances').delete().eq('id', id);
    await loadAllData(false);
}
