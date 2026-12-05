// =========================================================
// CONFIGURATION SUPABASE
// =========================================================
const SUPABASE_URL = 'https://tsvszkwrvempllfgbqpp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KnvrnprKiIvtoQmMJI9r5Q_dEAbOnZ-';
const ADMIN_PIN = '2026';
const SEAT_CHOICE_FEE = 3.00;
const REDUCED_TARIFF_DISCOUNT = 0.25; // -25% pour Tarif Réduit

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// État global
let allSeances = [];
let allReservations = [];
let allPromos = [];
let siteSettings = { maintenance_mode: false, maintenance_message: '' };
let selectedSeance = null;
let creationMode = 'single';
let isAdminUnlocked = false;
let countdownTimerInterval = null;

// État du calendrier interactif
let currentCalYear = new Date().getFullYear();
let currentCalMonth = new Date().getMonth();
let selectedDateKey = null;
let displayLayout = 'calendar';

// État du placement, promo & billets courants
let seatSelectionMode = 'auto';
let selectedSeats = [];
let activePromo = null;
let currentIndividualTickets = [];

function toLocalDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getDefaultOpeningDate(sessionDate) {
    const d = new Date(sessionDate);
    d.setMonth(d.getMonth() - 1);
    return d;
}

function isSessionOpenForPublic(seance) {
    if (!seance.ouverture_billetterie) return true;
    return new Date() >= new Date(seance.ouverture_billetterie);
}

// =========================================================
// INITIALISATION & ÉCOUTE DE LA FENÊTRE PLAN DE SALLE
// =========================================================
document.addEventListener('DOMContentLoaded', async () => {
    lucide.createIcons();
    initDefaultCategoryRows();
    await loadAllData(true);
    startLiveCountdowns();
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
        const { data: settings } = await sb
            .from('site_settings')
            .select('*')
            .eq('id', 1)
            .single();

        if (settings) {
            siteSettings = settings;
            applyMaintenanceOverlay();
        }

        const { data: seances, error: errS } = await sb
            .from('seances')
            .select(`*, seance_categories(*)`)
            .order('date_heure', { ascending: true });

        if (errS) throw errS;
        allSeances = seances || [];

        const { data: resas, error: errR } = await sb
            .from('reservations')
            .select(`*, seances(date_heure), seance_categories(nom, zone, prix, couleur)`)
            .order('created_at', { ascending: false });

        if (!errR) allReservations = resas || [];

        const { data: promos, error: errP } = await sb
            .from('promo_codes')
            .select('*')
            .order('created_at', { ascending: false });

        if (!errP) allPromos = promos || [];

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

function applyMaintenanceOverlay() {
    const overlay = document.getElementById('maintenance-overlay');
    const customText = document.getElementById('maintenance-custom-text');
    const isAdminViewActive = !document.getElementById('view-admin').classList.contains('hidden');

    if (siteSettings.maintenance_message) {
        customText.textContent = siteSettings.maintenance_message;
    }

    if (siteSettings.maintenance_mode && !isAdminViewActive) {
        overlay.classList.remove('hidden');
    } else {
        overlay.classList.add('hidden');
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
        btnPub.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-or/20 text-orClair border border-or/40 transition';
        btnAdm.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-semibold text-ivoire/80 hover:text-orClair border border-transparent hover:border-or/40 flex items-center gap-1.5 transition';
    } else {
        btnAdm.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-or/20 text-orClair border border-or/40 flex items-center gap-1.5 transition';
        btnPub.className = 'px-3 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-semibold text-ivoire/80 hover:text-orClair border border-transparent hover:border-or/40 transition';
    }
    applyMaintenanceOverlay();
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
// COMPTE À REBOURS EN DIRECT
// =========================================================
function formatCountdownString(targetIso) {
    const diff = new Date(targetIso).getTime() - Date.now();
    if (diff <= 0) return null;

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const seconds = Math.floor((diff / 1000) % 60);

    const parts = [];
    if (days > 0) parts.push(`${days}j`);
    parts.push(`${String(hours).padStart(2, '0')}h`);
    parts.push(`${String(minutes).padStart(2, '0')}m`);
    parts.push(`${String(seconds).padStart(2, '0')}s`);
    return parts.join(' ');
}

function startLiveCountdowns() {
    if (countdownTimerInterval) clearInterval(countdownTimerInterval);
    countdownTimerInterval = setInterval(() => {
        const els = document.querySelectorAll('[data-countdown-target]');
        let needsRerender = false;
        els.forEach(el => {
            const target = el.dataset.countdownTarget;
            const formatted = formatCountdownString(target);
            if (!formatted) {
                needsRerender = true;
            } else {
                el.textContent = formatted;
            }
        });
        if (needsRerender) renderCalendarAndSessions();
    }, 1000);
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

    const monthPrefix = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}`;
    const monthSeances = allSeances.filter(s => toLocalDateKey(new Date(s.date_heure)).startsWith(monthPrefix));
    document.getElementById('calendar-month-count').textContent =
        monthSeances.length > 0
            ? `${monthSeances.length} représentation${monthSeances.length > 1 ? 's' : ''} ce mois-ci`
            : 'Aucune représentation programmée ce mois-ci';

    const firstDayWeekday = (monthDate.getDay() + 6) % 7;
    const daysInMonth = new Date(currentCalYear, currentCalMonth + 1, 0).getDate();

    const grid = document.getElementById('calendar-days-grid');
    let cellsHtml = '';

    for (let i = 0; i < firstDayWeekday; i++) {
        cellsHtml += `<div class="h-14 sm:h-16 rounded-xl bg-white/[0.02]"></div>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const key = `${currentCalYear}-${String(currentCalMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const daySeances = sessionsByDate.get(key) || [];
        const hasSessions = daySeances.length > 0;
        const isSelected = selectedDateKey === key;

        const allSoldOut = hasSessions && daySeances.every(s => {
            const rem = (s.seance_categories || []).reduce((acc, c) => acc + c.places_restantes, 0);
            return s.statut === 'complet' || rem === 0;
        });

        const allUpcoming = hasSessions && daySeances.every(s => !isSessionOpenForPublic(s));

        let baseClasses = 'h-14 sm:h-16 rounded-xl p-1.5 sm:p-2 flex flex-col justify-between transition relative text-left ';
        if (isSelected) {
            baseClasses += 'bg-gradient-to-br from-[#E5C158] to-[#B8860B] text-velours font-bold ring-2 ring-orClair shadow-lg cursor-pointer';
        } else if (hasSessions) {
            baseClasses += 'bg-veloursClair border border-or/45 hover:border-or text-ivoire cursor-pointer';
        } else {
            baseClasses += 'bg-white/[0.03] border border-transparent text-ivoire/30 cursor-default';
        }

        let badgeHtml = `<span class="text-[9px] opacity-40 hidden sm:inline">Relâche</span>`;
        if (hasSessions) {
            if (allSoldOut) {
                badgeHtml = `<span class="text-[9px] uppercase font-bold ${isSelected ? 'text-velours' : 'text-red-400'}">Complet</span>`;
            } else if (allUpcoming) {
                badgeHtml = `<div class="flex items-center gap-1">
                    <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-velours' : 'bg-amber-400'}"></span>
                    <span class="text-[9px] font-semibold ${isSelected ? 'text-velours' : 'text-amber-300'}">Bientôt</span>
                </div>`;
            } else {
                badgeHtml = `<div class="flex items-center gap-1">
                    <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-velours' : 'bg-emerald-400'}"></span>
                    <span class="text-[10px] font-semibold ${isSelected ? 'text-velours' : 'text-orClair'}">${daySeances.length} séance${daySeances.length > 1 ? 's' : ''}</span>
                </div>`;
            }
        }

        cellsHtml += `
            <button type="button" onclick="selectCalendarDay('${key}')" class="${baseClasses}">
                <span class="text-xs sm:text-sm leading-none">${day}</span>
                <div>${badgeHtml}</div>
            </button>
        `;
    }

    grid.innerHTML = cellsHtml;
    renderSelectedDayPanel(sessionsByDate);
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
                <p class="text-xs text-ivoire/60 mt-1">Aucune représentation n'est programmée ce jour-là. Cliquez sur une date avec une pastille dans le calendrier.</p>
            </div>
        `;
        return;
    }

    panel.innerHTML = `
        <div class="border-b border-or/20 pb-4 mb-5">
            <span class="text-[11px] uppercase tracking-widest text-or font-bold">Séances du jour</span>
            <h3 class="font-theatre text-2xl sm:text-3xl font-bold text-ivoire capitalize mt-0.5">${formattedDay}</h3>
        </div>

        <div class="space-y-4">
            ${daySeances.map(s => {
                const dt = new Date(s.date_heure);
                const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
                const momentLabel = dt.getHours() < 18 ? 'Séance Matinée' : 'Séance Soirée';

                const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
                const totalRestantes = cats.reduce((acc, c) => acc + c.places_restantes, 0);
                const minPrix = cats.length ? Math.min(...cats.map(c => Number(c.prix))) : 0;
                const isSoldOut = s.statut === 'complet' || totalRestantes === 0;
                const isOpen = isSessionOpenForPublic(s);

                let statusBadge = `<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">En vente</span>`;
                if (isSoldOut) {
                    statusBadge = `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">COMPLET</span>`;
                } else if (!isOpen) {
                    statusBadge = `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">Ouverture programmée</span>`;
                }

                let footerHtml = '';
                if (isSoldOut) {
                    footerHtml = `
                        <div class="flex items-center justify-between pt-3 border-t border-or/15">
                            <span class="text-xs text-red-300 font-semibold">Toutes les places ont été attribuées</span>
                            <button disabled class="bg-white/10 text-white/40 cursor-not-allowed px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider">Complet</button>
                        </div>
                    `;
                } else if (!isOpen) {
                    const openDateObj = new Date(s.ouverture_billetterie);
                    const openStr = openDateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
                    const cdInitial = formatCountdownString(s.ouverture_billetterie) || 'Imminent';

                    footerHtml = `
                        <div class="pt-3 border-t border-or/15 bg-amber-950/35 -mx-5 -mb-5 p-4 rounded-b-2xl border-t-amber-500/30">
                            <div class="flex items-center justify-between gap-2">
                                <div>
                                    <span class="text-[10px] uppercase tracking-wider text-amber-300 font-bold block">Ouverture des ventes le ${openStr}</span>
                                    <span class="text-xs text-ivoire/70">Dès <strong>${minPrix} €</strong></span>
                                </div>
                                <div class="text-right bg-velours px-3 py-1.5 rounded-xl border border-amber-400/40">
                                    <span class="text-[9px] uppercase tracking-widest text-amber-300/80 block">Compte à rebours</span>
                                    <span data-countdown-target="${s.ouverture_billetterie}" class="font-mono font-bold text-sm text-orClair">${cdInitial}</span>
                                </div>
                            </div>
                        </div>
                    `;
                } else {
                    footerHtml = `
                        <div class="flex items-center justify-between pt-3 border-t border-or/15">
                            <div>
                                <span class="text-[10px] uppercase tracking-wider text-ivoire/50 block">À partir de</span>
                                <span class="text-lg font-bold text-or">${minPrix} €</span>
                            </div>
                            <button onclick="openBookingModal('${s.id}')" class="btn-gold px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-1.5">
                                <i data-lucide="ticket" class="w-4 h-4"></i>
                                Réserver
                            </button>
                        </div>
                    `;
                }

                return `
                    <div class="bg-velours border border-or/35 rounded-2xl p-5 hover:border-or transition overflow-hidden">
                        <div class="flex items-center justify-between gap-2 mb-3">
                            <div class="flex items-center gap-2.5">
                                <span class="px-3 py-1 rounded-lg bg-or/20 border border-or/40 text-orClair font-bold text-base flex items-center gap-1.5">
                                    <i data-lucide="clock" class="w-4 h-4 text-or"></i>
                                    ${timeStr}
                                </span>
                                <span class="text-xs uppercase tracking-wider font-semibold text-ivoire/80">${momentLabel}</span>
                            </div>
                            ${statusBadge}
                        </div>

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

                        ${footerHtml}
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
        const isOpen = isSessionOpenForPublic(s);

        let actionHtml = '';
        if (isSoldOut) {
            actionHtml = `<button disabled class="bg-white/10 text-white/40 cursor-not-allowed px-5 py-2.5 rounded-xl font-bold text-xs uppercase">Complet</button>`;
        } else if (!isOpen) {
            const openStr = new Date(s.ouverture_billetterie).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
            actionHtml = `<span class="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-semibold">Ouvre le ${openStr}</span>`;
        } else {
            actionHtml = `<button onclick="openBookingModal('${s.id}')" class="btn-gold px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider">Réserver</button>`;
        }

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
                        <p class="text-xs text-ivoire/60 mt-0.5">Opéra de Vichy • Dès <strong class="text-or">${minPrix} €</strong></p>
                    </div>
                </div>
                <div class="self-end sm:self-center">${actionHtml}</div>
            </div>
        `;
    }).join('');
}

// =========================================================
// MODALE RÉSERVATION CLIENT & E-BILLETS INDIVIDUELS
// =========================================================
function openBookingModal(seanceId) {
    selectedSeance = allSeances.find(s => s.id === seanceId);
    if (!selectedSeance) return;

    if (!isSessionOpenForPublic(selectedSeance)) {
        return alert('La billetterie pour cette séance n’est pas encore ouverte.');
    }

    selectedSeats = [];
    activePromo = null;
    document.getElementById('book-promo-input').value = '';
    document.getElementById('book-tariff-type').value = 'plein';
    document.getElementById('promo-feedback').classList.add('hidden');
    document.getElementById('booking-step-form').classList.remove('hidden');
    document.getElementById('booking-step-success').classList.add('hidden');

    const d = new Date(selectedSeance.date_heure);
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

    const popup = window.open(url, 'PlanSalleOperaVichy', `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`);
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
        const tariffType = document.getElementById('book-tariff-type').value;

        if (!selectedRadio) {
            totalEl.textContent = '0,00 €';
            discountTag.classList.add('hidden');
            return;
        }
        const basePrix = parseFloat(selectedRadio.dataset.prix);
        const effectivePrix = tariffType === 'reduit' ? basePrix * (1 - REDUCED_TARIFF_DISCOUNT) : basePrix;
        const max = parseInt(selectedRadio.dataset.max, 10);
        if (parseInt(qtyInput.value, 10) > max) qtyInput.value = max;
        subTotal = effectivePrix * (parseInt(qtyInput.value, 10) || 1);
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
        discountTag.textContent = `(Remise promo -${discount.toFixed(2).replace('.', ',')} €)`;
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
        btn.textContent = 'Génération des E-Billets...';

        const catId = selectedRadio.value;
        const qty = parseInt(document.getElementById('book-qty').value, 10);
        const tariffType = document.getElementById('book-tariff-type').value;
        const basePrix = parseFloat(selectedRadio.dataset.prix);

        // Si tarif réduit (-25%), on passe la réduction en négatif via p_supplement_unitaire
        const tariffDelta = tariffType === 'reduit' ? -(basePrix * REDUCED_TARIFF_DISCOUNT) : 0;
        const tariffLabel = tariffType === 'reduit' ? 'Tarif Réduit (-25%)' : 'Tarif Plein';

        try {
            const { data, error } = await sb.rpc('reserver_billets', {
                p_seance_id: selectedSeance.id,
                p_categorie_id: catId,
                p_client_nom: nom,
                p_client_email: email,
                p_quantite: qty,
                p_sieges: [],
                p_supplement_unitaire: tariffDelta,
                p_code_promo: promoCodeStr,
                p_is_admin: false
            });

            if (error) throw error;

            const catObj = selectedSeance.seance_categories.find(c => c.id === catId);
            const unitPrice = Number(data.montant_total) / qty;

            const tickets = [];
            for (let i = 1; i <= qty; i++) {
                tickets.push({
                    ticketCode: `${data.reference}-${String(i).padStart(2, '0')}`,
                    dossierRef: data.reference,
                    index: i,
                    totalCount: qty,
                    nom,
                    dateIso: selectedSeance.date_heure,
                    categorieNom: catObj.nom,
                    categorieCouleur: catObj.couleur,
                    zoneLabel: catObj.zone,
                    siegeLabel: `Placement libre (${tariffLabel})`,
                    prixUnitaire: unitPrice
                });
            }

            showIndividualTicketsConfirmation(tickets);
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
        btn.textContent = 'Génération des E-Billets...';

        try {
            const byCat = {};
            selectedSeats.forEach(s => {
                if (!byCat[s.catId]) byCat[s.catId] = [];
                byCat[s.catId].push(s);
            });

            const tickets = [];
            let promoUsed = false;
            let globalIdx = 1;
            const totalSeatsCount = selectedSeats.length;

            for (const [catId, seatObjs] of Object.entries(byCat)) {
                const seatIds = seatObjs.map(s => s.id);
                const { data, error } = await sb.rpc('reserver_billets', {
                    p_seance_id: selectedSeance.id,
                    p_categorie_id: catId,
                    p_client_nom: nom,
                    p_client_email: email,
                    p_quantite: seatIds.length,
                    p_sieges: seatIds,
                    p_supplement_unitaire: SEAT_CHOICE_FEE,
                    p_code_promo: !promoUsed ? promoCodeStr : null,
                    p_is_admin: false
                });
                if (error) throw error;
                if (promoCodeStr) promoUsed = true;

                const unitPrice = Number(data.montant_total) / seatIds.length;
                seatObjs.forEach((sObj, localIdx) => {
                    tickets.push({
                        ticketCode: `${data.reference}-${String(localIdx + 1).padStart(2, '0')}`,
                        dossierRef: data.reference,
                        index: globalIdx++,
                        totalCount: totalSeatsCount,
                        nom,
                        dateIso: selectedSeance.date_heure,
                        categorieNom: sObj.catObj.nom,
                        categorieCouleur: sObj.catObj.couleur,
                        zoneLabel: sObj.zoneLabel,
                        siegeLabel: `Fauteuil ${sObj.id}`,
                        prixUnitaire: unitPrice
                    });
                });
            }

            showIndividualTicketsConfirmation(tickets);
            await loadAllData(false);
        } catch (err) {
            alert(err.message || 'Erreur lors de la réservation des fauteuils.');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirmer la réservation';
        }
    }
}

// =========================================================
// APERÇU VISUEL HD DES BILLETS & PDF (1 BILLET PAR PAGE)
// =========================================================
async function showIndividualTicketsConfirmation(tickets) {
    currentIndividualTickets = tickets;

    if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
    }

    document.getElementById('success-subtitle').textContent =
        `${tickets.length} E-Billet${tickets.length > 1 ? 's' : ''} individuel${tickets.length > 1 ? 's' : ''} généré${tickets.length > 1 ? 's' : ''} (1 QR Code unique par entrée).`;

    document.getElementById('btn-download-pdf').innerHTML = `
        <i data-lucide="download" class="w-4 h-4"></i>
        Télécharger ${tickets.length > 1 ? `mes ${tickets.length} E-Billets PDF` : 'mon E-Billet PDF'}
    `;

    // Afficher directement l'aperçu HD graphique de chaque billet !
    const previewContainer = document.getElementById('individual-tickets-preview');
    previewContainer.innerHTML = tickets.map(t => {
        const imgUrl = renderLuxuryTicketCanvas(t);
        return `
            <div class="rounded-2xl overflow-hidden border border-or/50 shadow-xl">
                <img src="${imgUrl}" alt="E-Billet ${t.ticketCode}" class="w-full h-auto block" />
            </div>
        `;
    }).join('');

    document.getElementById('booking-step-form').classList.add('hidden');
    document.getElementById('booking-step-success').classList.remove('hidden');
    lucide.createIcons();
}

function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function renderLuxuryTicketCanvas(t) {
    const W = 1600;
    const H = 680;
    const stubX = 1140;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#2A0711');
    bgGrad.addColorStop(0.5, '#150308');
    bgGrad.addColorStop(1, '#24060E');
    roundRectPath(ctx, 0, 0, W, H, 28);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    const glowGrad = ctx.createRadialGradient(420, 120, 20, 420, 120, 620);
    glowGrad.addColorStop(0, 'rgba(212, 175, 55, 0.16)');
    glowGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, stubX, H);

    ctx.save();
    roundRectPath(ctx, 0, 0, W, H, 28);
    ctx.clip();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(stubX, 0, W - stubX, H);
    ctx.restore();

    const goldGrad = ctx.createLinearGradient(0, 0, W, 0);
    goldGrad.addColorStop(0, '#B58E22');
    goldGrad.addColorStop(0.5, '#F6E6B4');
    goldGrad.addColorStop(1, '#B58E22');

    ctx.strokeStyle = goldGrad;
    ctx.lineWidth = 5;
    roundRectPath(ctx, 12, 12, W - 24, H - 24, 22);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 24, 24, W - 48, H - 48, 16);
    ctx.stroke();

    const corners = [[38, 38], [W - 38, 38], [38, H - 38], [W - 38, H - 38]];
    ctx.fillStyle = '#D4AF37';
    corners.forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
    });

    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(stubX, 30);
    ctx.lineTo(stubX, H - 30);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(stubX, 0, 18, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(stubX, H, 18, Math.PI, Math.PI * 2);
    ctx.fill();

    const leftX = 64;
    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('OPÉRA DE VICHY  •  SALLE À L’ITALIENNE', leftX, 76);

    ctx.fillStyle = 'rgba(212, 175, 55, 0.18)';
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, stubX - 210, 48, 170, 38, 19);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F3E5AB';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`BILLET ${t.index} / ${t.totalCount}`, stubX - 125, 73);
    ctx.textAlign = 'left';

    ctx.fillStyle = goldGrad;
    ctx.font = '900 58px "Cinzel Decorative", Georgia, serif';
    ctx.fillText('LE 7ÈME CIEL', leftX, 146);

    ctx.fillStyle = '#F3E5AB';
    ctx.font = 'italic 600 26px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('La Grande Comédie Musicale — Saison Officielle', leftX, 184);

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftX, 208);
    ctx.lineTo(stubX - 45, 208);
    ctx.stroke();

    const dateObj = new Date(t.dateIso);
    const dateFormatted = dateObj.toLocaleDateString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
    const dateCap = dateFormatted.charAt(0).toUpperCase() + dateFormatted.slice(1);
    const timeFormatted = dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('TITULAIRE DU BILLET', leftX, 246);

    ctx.fillStyle = '#FAF6EE';
    ctx.font = '700 27px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(t.nom, leftX, 282);

    const col2X = 560;
    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('REPRÉSENTATION', col2X, 246);

    ctx.fillStyle = '#FAF6EE';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(dateCap, col2X, 280);

    ctx.fillStyle = '#F3E5AB';
    ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Lever de rideau à ${timeFormatted}`, col2X, 310);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, leftX, 344, stubX - leftX - 45, 138, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = t.categorieCouleur || '#D4AF37';
    ctx.beginPath();
    ctx.arc(leftX + 34, 396, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CATÉGORIE & PLACE ATTRIBUÉE', leftX + 62, 384);

    ctx.fillStyle = '#F3E5AB';
    ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${t.categorieNom} — ${t.siegeLabel}`, leftX + 62, 422);

    ctx.fillStyle = 'rgba(250, 246, 238, 0.8)';
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Emplacement : ${t.zoneLabel}`, leftX + 62, 456);

    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Tarif : ${Number(t.prixUnitaire).toFixed(2).replace('.', ',')} € TTC`, leftX, 535);

    ctx.fillStyle = 'rgba(250, 246, 238, 0.65)';
    ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('1 Rue du Casino, 03200 Vichy  •  Ouverture des portes 45 minutes avant le spectacle.', leftX, 576);
    ctx.fillText('Présentez ce billet (imprimé ou sur smartphone) au contrôle d’accès de l’Opéra.', leftX, 604);

    const stubCenterX = stubX + (W - stubX) / 2;
    ctx.textAlign = 'center';

    ctx.fillStyle = '#F3E5AB';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CONTRÔLE D’ACCÈS', stubCenterX, 78);

    ctx.fillStyle = '#D4AF37';
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('ENTRÉE UNIQUE', stubCenterX, 104);

    const qrCanvas = document.createElement('canvas');
    new QRious({
        element: qrCanvas,
        value: `OPERA-VICHY|LE7ECIEL|${t.ticketCode}|${t.nom}|${t.siegeLabel}|${t.dateIso}`,
        size: 320,
        background: '#ffffff',
        foreground: '#160409',
        level: 'H'
    });

    const qrSize = 250;
    const qrX = stubCenterX - qrSize / 2;
    const qrY = 132;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 4;
    roundRectPath(ctx, qrX - 14, qrY - 14, qrSize + 28, qrSize + 28, 18);
    ctx.fill();
    ctx.stroke();

    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

    ctx.fillStyle = '#FAF6EE';
    ctx.font = '700 22px monospace';
    ctx.fillText(t.ticketCode, stubCenterX, 442);

    ctx.fillStyle = '#D4AF37';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(t.siegeLabel.length > 22 ? t.siegeLabel.slice(0, 22) + '…' : t.siegeLabel, stubCenterX, 482);

    ctx.fillStyle = 'rgba(243, 229, 171, 0.8)';
    ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(t.categorieNom, stubCenterX, 512);

    const bars = [4, 2, 6, 2, 4, 4, 2, 6, 2, 2, 4, 6, 2, 4, 2, 4, 6, 2, 4];
    let bx = stubCenterX - 110;
    ctx.fillStyle = 'rgba(212, 175, 55, 0.85)';
    bars.forEach((bw, i) => {
        if (i % 2 === 0) ctx.fillRect(bx, 552, bw * 2.2, 54);
        bx += bw * 3.1;
    });

    return canvas.toDataURL('image/png', 1.0);
}

async function downloadTicketPDF() {
    if (!currentIndividualTickets || currentIndividualTickets.length === 0) return;

    const btn = document.getElementById('btn-download-pdf');
    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = 'Création des billets HD...';

    if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    currentIndividualTickets.forEach((t, idx) => {
        if (idx > 0) doc.addPage();

        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, 297, 210, 'F');

        doc.setTextColor(120, 95, 65);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(`OPÉRA DE VICHY — BILLETTERIE OFFICIELLE « LE 7ÈME CIEL »  |  E-BILLET ${t.index} SUR ${t.totalCount}`, 148.5, 22, { align: 'center' });

        const ticketImgData = renderLuxuryTicketCanvas(t);
        doc.addImage(ticketImgData, 'PNG', 15, 34, 267, 113.5);

        doc.setDrawColor(212, 175, 55);
        doc.setLineWidth(0.4);
        doc.roundedRect(15, 158, 267, 32, 3, 3, 'S');

        doc.setTextColor(40, 12, 20);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('CONSIGNES D’ACCÈS — OPÉRA DE VICHY (1 RUE DU CASINO, 03200 VICHY)', 21, 166);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(75, 60, 65);
        doc.text('• Ce billet est strictement individuel : chaque spectateur doit présenter son propre QR Code à l’entrée de la salle.', 21, 173);
        doc.text('• Vous pouvez présenter ce document imprimé sur papier A4 ou directement sur l’écran lumineux de votre téléphone.', 21, 179);
        doc.text('• Fermeture des portes au lever de rideau : par respect pour les artistes et le public, l’accès en salle sera suspendu jusqu’à l’entracte.', 21, 185);
    });

    const firstRef = currentIndividualTickets[0].dossierRef.replace(/[^a-zA-Z0-9-]/g, '_');
    doc.save(`E-Billets-Le7emeCiel-${firstRef}.pdf`);

    btn.disabled = false;
    btn.innerHTML = originalHtml;
    lucide.createIcons();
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
        r.reference.toLowerCase() === q ||
        r.client_email.toLowerCase() === q ||
        q.startsWith(r.reference.toLowerCase())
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
                    <div class="font-bold text-sm text-ivoire">${r.client_nom} (${r.quantite} billet${r.quantite > 1 ? 's' : ''})</div>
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

    const unitPrice = Number(r.montant_total) / r.quantite;
    const catNom = r.seance_categories ? r.seance_categories.nom : 'Billet';
    const catCouleur = r.seance_categories ? r.seance_categories.couleur : '#D4AF37';
    const zoneNom = r.seance_categories ? r.seance_categories.zone : 'Opéra de Vichy';
    const dateIso = r.seances ? r.seances.date_heure : new Date().toISOString();

    const tickets = [];
    for (let i = 0; i < r.quantite; i++) {
        const seatName = (r.sieges && r.sieges[i]) ? `Fauteuil ${r.sieges[i]}` : 'Placement libre';
        tickets.push({
            ticketCode: `${r.reference}-${String(i + 1).padStart(2, '0')}`,
            dossierRef: r.reference,
            index: i + 1,
            totalCount: r.quantite,
            nom: r.client_nom,
            dateIso: dateIso,
            categorieNom: catNom,
            categorieCouleur: catCouleur,
            zoneLabel: zoneNom,
            siegeLabel: seatName,
            prixUnitaire: unitPrice
        });
    }

    showIndividualTicketsConfirmation(tickets);
    document.getElementById('modal-booking').classList.remove('hidden');
}

// =========================================================
// ESPACE RÉGIE : CONTRÔLE ENTRÉE (SCANNER) & EXPORT CSV
// =========================================================
async function handleTicketScan(e) {
    e.preventDefault();
    const input = document.getElementById('scan-ticket-input');
    const resultBox = document.getElementById('scan-result-box');
    let rawValue = input.value.trim();
    if (!rawValue) return;

    // Si le QR Code complet est scanné (OPERA-VICHY|LE7ECIEL|7CIEL-XXXXXX-01|...), extraire le code billet
    if (rawValue.includes('|')) {
        const parts = rawValue.split('|');
        if (parts.length >= 3) rawValue = parts[2];
    }

    const { data, error } = await sb.rpc('valider_entree_billet', {
        p_code_billet: rawValue
    });

    resultBox.classList.remove('hidden');

    if (error || !data || data.status === 'invalid') {
        resultBox.className = 'mt-6 p-5 rounded-2xl border border-red-500/50 bg-red-950/60 text-left';
        resultBox.innerHTML = `
            <div class="flex items-center gap-3 text-red-300 font-bold text-base">
                <i data-lucide="x-circle" class="w-6 h-6 shrink-0"></i>
                <span>BILLET INVALIDE OU INCONNU</span>
            </div>
            <p class="text-xs text-red-200/80 mt-1">Le code <strong>${rawValue}</strong> ne correspond à aucune réservation enregistrée.</p>
        `;
    } else if (data.status === 'already_scanned') {
        resultBox.className = 'mt-6 p-5 rounded-2xl border border-amber-500/60 bg-amber-950/60 text-left';
        resultBox.innerHTML = `
            <div class="flex items-center gap-3 text-amber-300 font-bold text-base">
                <i data-lucide="alert-triangle" class="w-6 h-6 shrink-0"></i>
                <span>DOUBLON — BILLET DÉJÀ SCANNÉ !</span>
            </div>
            <div class="text-xs text-ivoire/90 mt-2 space-y-1">
                <div><strong>Code :</strong> ${data.code}</div>
                <div><strong>Titulaire :</strong> ${data.client}</div>
                <div><strong>Placement :</strong> ${data.categorie} ${data.sieges && data.sieges.length ? `(${data.sieges.join(', ')})` : ''}</div>
            </div>
        `;
    } else {
        resultBox.className = 'mt-6 p-5 rounded-2xl border border-emerald-500/60 bg-emerald-950/60 text-left';
        resultBox.innerHTML = `
            <div class="flex items-center gap-3 text-emerald-300 font-bold text-base">
                <i data-lucide="check-circle-2" class="w-6 h-6 shrink-0"></i>
                <span>ENTRÉE VALIDÉE — BIENVENUE !</span>
            </div>
            <div class="text-xs text-ivoire mt-2 space-y-1">
                <div><strong>Billet :</strong> ${data.code} (${data.deja_scannes}/${data.quantite_totale} entrée(s) du dossier validée(s))</div>
                <div><strong>Spectateur :</strong> ${data.client}</div>
                <div><strong>Placement :</strong> ${data.categorie} ${data.sieges && data.sieges.length ? `— Fauteuils : ${data.sieges.join(', ')}` : '— Placement libre'}</div>
            </div>
        `;
        await loadAllData(false);
    }

    input.value = '';
    input.focus();
    lucide.createIcons();
}

function exportReservationsCSV() {
    if (allReservations.length === 0) return alert('Aucune réservation à exporter.');

    const headers = ['Reference', 'Titulaire', 'Email', 'Date_Seance', 'Categorie', 'Fauteuils', 'Quantite', 'Billets_Scannes', 'Code_Promo', 'Montant_TTC'];
    const rows = allReservations.map(r => {
        const dateStr = r.seances ? new Date(r.seances.date_heure).toLocaleString('fr-FR') : '';
        const catStr = r.seance_categories ? r.seance_categories.nom : '';
        const siegesStr = (r.sieges && r.sieges.length > 0) ? r.sieges.join(' / ') : 'Placement libre';
        const scannesCount = Array.isArray(r.billets_scannes) ? r.billets_scannes.length : 0;

        return [
            r.reference,
            `"${(r.client_nom || '').replace(/"/g, '""')}"`,
            r.client_email || '',
            `"${dateStr}"`,
            `"${catStr}"`,
            `"${siegesStr}"`,
            r.quantite,
            `${scannesCount}/${r.quantite}`,
            r.code_promo || '',
            Number(r.montant_total).toFixed(2)
        ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Billetterie-Le7emeCiel-OperaVichy-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
}

// =========================================================
// ESPACE RÉGIE : SÉANCES, COMPLET, BLOCAGE & GUICHET
// =========================================================
function openBulkModal() {
    document.getElementById('modal-bulk').classList.remove('hidden');
}

function toggleCustomOpeningInput() {
    const rule = document.querySelector('input[name="opening-rule"]:checked').value;
    document.getElementById('custom-opening-wrapper').classList.toggle('hidden', rule !== 'custom');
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

function computeOpeningIso(sessionDateObj) {
    const rule = document.querySelector('input[name="opening-rule"]:checked').value;
    if (rule === 'now') return new Date().toISOString();
    if (rule === 'custom') {
        const val = document.getElementById('custom-opening-datetime').value;
        return val ? new Date(val).toISOString() : getDefaultOpeningDate(sessionDateObj).toISOString();
    }
    return getDefaultOpeningDate(sessionDateObj).toISOString();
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
        if (!dateVal || !timeVal) {
            btn.disabled = false;
            btn.textContent = 'Générer & Publier';
            return alert('Renseigne la date et l’heure.');
        }
        const sDate = new Date(`${dateVal}T${timeVal}:00`);
        seancesToCreate.push({
            date_heure: sDate.toISOString(),
            ouverture_billetterie: computeOpeningIso(sDate)
        });
    } else {
        const startStr = document.getElementById('multi-start').value;
        const endStr = document.getElementById('multi-end').value;
        const times = document.getElementById('multi-times').value.split(',').map(t => t.trim()).filter(Boolean);
        const allowedDays = [...document.querySelectorAll('.multi-day:checked')].map(cb => parseInt(cb.value, 10));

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
                    const sDate = new Date(`${yyyy}-${mm}-${dd}T${t}:00`);
                    seancesToCreate.push({
                        date_heure: sDate.toISOString(),
                        ouverture_billetterie: computeOpeningIso(sDate)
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
                    places_restantes: ct.quota,
                    places_bloquees: 0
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

async function toggleSeanceStatus(seanceId, currentStatut) {
    const newStatut = currentStatut === 'complet' ? 'ouverte' : 'complet';
    await sb.from('seances').update({ statut: newStatut }).eq('id', seanceId);
    await loadAllData(false);
}

async function updateSeanceOpening(seanceId, mode) {
    let newIso = null;
    if (mode === 'now') {
        newIso = new Date().toISOString();
    } else {
        const input = document.getElementById(`open-input-${seanceId}`);
        if (!input || !input.value) return alert('Choisis une date et heure valide.');
        newIso = new Date(input.value).toISOString();
    }
    await sb.from('seances').update({ ouverture_billetterie: newIso }).eq('id', seanceId);
    await loadAllData(false);
}

async function adjustCategoryBlock(catId, currentRestantes, currentBloquees) {
    const action = prompt(
        `Gestion des places sur cette catégorie :\n` +
        `• Places disponibles actuelles : ${currentRestantes}\n` +
        `• Places déjà bloquées temporairement : ${currentBloquees}\n\n` +
        `Entrez un nombre POSITIF pour bloquer des places (ex: 10)\n` +
        `Ou un nombre NÉGATIF pour débloquer des places (ex: -5) :`
    );
    if (action === null) return;
    const delta = parseInt(action, 10);
    if (isNaN(delta) || delta === 0) return;

    if (delta > 0 && delta > currentRestantes) {
        return alert(`Impossible de bloquer ${delta} places (seulement ${currentRestantes} disponibles).`);
    }
    if (delta < 0 && Math.abs(delta) > currentBloquees) {
        return alert(`Impossible de libérer ${Math.abs(delta)} places (seulement ${currentBloquees} bloquées).`);
    }

    await sb.from('seance_categories').update({
        places_restantes: currentRestantes - delta,
        places_bloquees: currentBloquees + delta
    }).eq('id', catId);

    await loadAllData(false);
}

function openAdminBookingModal(preselectSeanceId = null) {
    if (allSeances.length === 0) return alert('Crée d’abord au moins une séance.');
    const selectS = document.getElementById('admin-book-seance');
    selectS.innerHTML = allSeances.map(s => {
        const d = new Date(s.date_heure).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        return `<option value="${s.id}" ${s.id === preselectSeanceId ? 'selected' : ''}>${d}</option>`;
    }).join('');

    document.getElementById('admin-book-seats').value = '';
    document.getElementById('admin-book-name').value = '';
    document.getElementById('admin-book-email').value = '';
    populateAdminBookingCategories();
    document.getElementById('modal-admin-booking').classList.remove('hidden');
}

function populateAdminBookingCategories() {
    const sId = document.getElementById('admin-book-seance').value;
    const sObj = allSeances.find(s => s.id === sId);
    const selectC = document.getElementById('admin-book-cat');
    if (!sObj) return;
    selectC.innerHTML = (sObj.seance_categories || []).map(c =>
        `<option value="${c.id}">${c.nom} (${c.prix}€) — ${c.places_restantes} dispo</option>`
    ).join('');
}

async function submitAdminBooking(e) {
    e.preventDefault();
    const seanceId = document.getElementById('admin-book-seance').value;
    const catId = document.getElementById('admin-book-cat').value;
    const rawSeats = document.getElementById('admin-book-seats').value.trim().toUpperCase();
    const seatsArray = rawSeats ? rawSeats.split(',').map(s => s.trim()).filter(Boolean) : [];
    const qty = seatsArray.length > 0 ? seatsArray.length : parseInt(document.getElementById('admin-book-qty').value, 10);
    const nom = document.getElementById('admin-book-name').value.trim();
    const email = document.getElementById('admin-book-email').value.trim();

    try {
        const { data, error } = await sb.rpc('reserver_billets', {
            p_seance_id: seanceId,
            p_categorie_id: catId,
            p_client_nom: nom || 'Invité Régie / Guichet',
            p_client_email: email || 'regie@opera-vichy.fr',
            p_quantite: qty,
            p_sieges: seatsArray,
            p_supplement_unitaire: 0,
            p_code_promo: null,
            p_is_admin: true
        });

        if (error) throw error;

        closeModal('modal-admin-booking');
        await loadAllData(false);
        alert(`Places réservées en régie (Réf : ${data.reference}).`);
    } catch (err) {
        alert('Erreur régie : ' + err.message);
    }
}

async function saveSiteSettings() {
    const maintenance_mode = document.getElementById('toggle-maintenance-checkbox').checked;
    const maintenance_message = document.getElementById('maintenance-message-input').value.trim();

    const { error } = await sb.from('site_settings').update({
        maintenance_mode,
        maintenance_message,
        updated_at: new Date().toISOString()
    }).eq('id', 1);

    if (error) return alert('Erreur : ' + error.message);
    await loadAllData(false);
    alert(maintenance_mode ? 'Mode Maintenance ACTIVÉ pour le public.' : 'Le site est de nouveau OUVERT au public.');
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
    ['seances', 'scanner', 'reservations', 'promos', 'site'].forEach(t => {
        document.getElementById(`admin-tab-${t}`).classList.toggle('hidden', t !== tab);
        document.getElementById(`tab-btn-${t}`).className = t === tab
            ? 'pb-3 px-2 text-sm font-semibold border-b-2 border-or text-orClair flex items-center gap-1.5'
            : 'pb-3 px-2 text-sm font-semibold border-b-2 border-transparent text-ivoire/60 hover:text-ivoire flex items-center gap-1.5';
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

    document.getElementById('toggle-maintenance-checkbox').checked = !!siteSettings.maintenance_mode;
    document.getElementById('maintenance-message-input').value = siteSettings.maintenance_message || '';

    const list = document.getElementById('admin-tab-seances');
    if (allSeances.length === 0) {
        list.innerHTML = `<p class="text-sm text-ivoire/60">Aucune séance créée pour le moment.</p>`;
    } else {
        list.innerHTML = allSeances.map(s => {
            const d = new Date(s.date_heure);
            const cats = (s.seance_categories || []).sort((a, b) => b.prix - a.prix);
            const isComplet = s.statut === 'complet';
            const isOpen = isSessionOpenForPublic(s);

            const openValForInput = s.ouverture_billetterie
                ? new Date(new Date(s.ouverture_billetterie).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
                : '';

            return `
                <div class="bg-veloursClair/85 art-nouveau-border rounded-2xl p-5 space-y-4">
                    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-or/15 pb-3.5">
                        <div class="flex flex-wrap items-center gap-2.5">
                            <span class="font-bold text-base text-ivoire capitalize">${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                            ${isComplet
                                ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/25 text-red-300 border border-red-500/40">COMPLET</span>`
                                : (isOpen
                                    ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Billetterie Ouverte</span>`
                                    : `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">Compte à rebours actif</span>`)
                            }
                        </div>

                        <div class="flex flex-wrap items-center gap-2">
                            <button onclick="openAdminBookingModal('${s.id}')" class="px-3 py-1.5 rounded-lg bg-or/20 hover:bg-or/30 text-orClair border border-or/40 text-xs font-semibold">
                                + Réserver / Bloquer
                            </button>
                            <button onclick="toggleSeanceStatus('${s.id}', '${s.statut}')" class="px-3 py-1.5 rounded-lg ${isComplet ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40' : 'bg-amber-950/70 text-amber-300 border-amber-500/40'} border text-xs font-semibold">
                                ${isComplet ? 'Rouvrir la vente' : 'Passer en Complet'}
                            </button>
                            <button onclick="deleteSeance('${s.id}')" class="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-500/30 text-xs flex items-center gap-1">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Supprimer
                            </button>
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 bg-velours/70 px-3.5 py-2.5 rounded-xl border border-or/15 text-xs">
                        <span class="text-ivoire/75">Ouverture des ventes : <strong class="text-orClair">${s.ouverture_billetterie ? new Date(s.ouverture_billetterie).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Immédiate'}</strong></span>
                        <div class="flex flex-wrap items-center gap-2">
                            <input type="datetime-local" id="open-input-${s.id}" value="${openValForInput}" class="bg-veloursClair border border-or/30 rounded-lg px-2.5 py-1 text-xs text-ivoire">
                            <button onclick="updateSeanceOpening('${s.id}', 'custom')" class="px-2.5 py-1 rounded-lg bg-or/20 text-orClair border border-or/40 hover:bg-or/30 font-semibold">Appliquer</button>
                            ${!isOpen ? `<button onclick="updateSeanceOpening('${s.id}', 'now')" class="px-2.5 py-1 rounded-lg bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-semibold">Ouvrir maintenant</button>` : ''}
                        </div>
                    </div>

                    <div class="flex flex-wrap gap-2.5">
                        ${cats.map(c => `
                            <div class="text-xs bg-velours px-3 py-2 rounded-xl border border-or/25 flex items-center gap-2.5">
                                <span class="w-2.5 h-2.5 rounded-full" style="background:${c.couleur}"></span>
                                <span>${c.nom} (${c.prix}€) :</span>
                                <strong class="text-orClair">${c.places_restantes}/${c.quota_total}</strong>
                                ${c.places_bloquees > 0 ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">${c.places_bloquees} bloquée(s)</span>` : ''}
                                <button onclick="adjustCategoryBlock('${c.id}', ${c.places_restantes}, ${c.places_bloquees || 0})" class="ml-1 px-2 py-0.5 rounded bg-white/10 hover:bg-or/30 text-[10px] text-orClair">
                                    Bloquer/Libérer
                                </button>
                            </div>
                        `).join('')}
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
        const scannesCount = Array.isArray(r.billets_scannes) ? r.billets_scannes.length : 0;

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
                <td class="p-4 text-xs">
                    <span class="font-bold text-ivoire">${r.quantite}</span>
                    <span class="block text-[10px] ${scannesCount === r.quantite ? 'text-emerald-400' : 'text-ivoire/50'}">${scannesCount}/${r.quantite} entré(s)</span>
                </td>
                <td class="p-4 font-bold text-emerald-400">${Number(r.montant_total).toFixed(2)} €</td>
                <td class="p-4">
                    <button onclick="reopenTicketPdf('${r.id}')" class="px-2.5 py-1 rounded-lg bg-or/20 text-orClair border border-or/40 text-xs hover:bg-or/30">
                        Billets PDF
                    </button>
                </td>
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
