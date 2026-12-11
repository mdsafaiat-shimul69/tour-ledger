/* =========================
   TourLedger - Offline Manager-Only Tour Cost Sheet Logic
   100% LocalStorage Powered (Zero Internet Required)
========================= */

const STORAGE_KEY = "tourledger_offline_data_v1";

let appData = loadData();
let activeTourId = null;

// Register Service Worker for Offline Caching
if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.log("SW Error:", err));
}

// ==========================================
// STORAGE & HELPERS
// ==========================================
function loadData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : { tours: [] };
    } catch (e) {
        return { tours: [] };
    }
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
}

function generateId(prefix = "id") {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

function formatCurrency(amount) {
    return `৳ ${Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(isoString) {
    if (!isoString) return "";
    const date = new Date(isoString);
    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[m]));
}

window.closeModal = function (modalId) {
    document.getElementById(modalId).hidden = true;
};

window.goHome = function () {
    activeTourId = null;
    document.getElementById("tourDetailView").hidden = true;
    document.getElementById("toursListView").hidden = false;
    renderToursList();
};

// ==========================================
// RENDER TOURS LIST
// ==========================================
function renderToursList() {
    const grid = document.getElementById("myToursGrid");
    const tours = appData.tours || [];

    if (tours.length === 0) {
        grid.innerHTML = `
            <div class="content-card" style="grid-column: 1 / -1;">
                <div class="empty-state">
                    <h3>No Group Tours Yet</h3>
                    <p>Click "+ Create New Tour" to start managing your first tour cost sheet offline.</p>
                </div>
            </div>
        `;
        return;
    }

    grid.innerHTML = tours.map((tour) => {
        const stats = calculateTourStats(tour);
        return `
            <div class="tour-card" onclick="openTourPortal('${tour.id}')">
                <div class="tour-card-top">
                    <div>
                        <h3>${escapeHTML(tour.name)}</h3>
                        <p>${tour.members.length} Team Members • Created ${formatDate(tour.createdAt)}</p>
                    </div>
                    <span class="role-badge">★ Manager</span>
                </div>
                <div class="tour-card-stats">
                    <span>Total Expense: <strong style="color:var(--text);">${formatCurrency(stats.grandTotalExpense)}</strong></span>
                    <span>Cash in Hand: <strong style="color:var(--blue);">${formatCurrency(stats.managerStockInHand)}</strong></span>
                </div>
            </div>
        `;
    }).join("");
}

// ==========================================
// CREATE TOUR
// ==========================================
document.getElementById("openCreateTourBtn").addEventListener("click", () => {
    document.getElementById("createTourForm").reset();
    document.getElementById("createTourModal").hidden = false;
});

document.getElementById("createTourForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const tourName = document.getElementById("tourNameInput").value.trim();
    const rawMembers = document.getElementById("tourMembersInput").value;

    const memberNames = rawMembers
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name.length > 0);

    if (!tourName || memberNames.length === 0) {
        alert("Please enter a tour name and at least one team member.");
        return;
    }

    const members = memberNames.map((name) => ({
        id: generateId("mem"),
        name: name
    }));

    const newTour = {
        id: generateId("tour"),
        name: tourName,
        createdAt: new Date().toISOString(),
        members: members,
        entries: []
    };

    appData.tours.unshift(newTour);
    saveData();
    closeModal("createTourModal");
    openTourPortal(newTour.id);
});

// ==========================================
// TOUR PORTAL & CALCULATIONS
// ==========================================
function calculateTourStats(tour) {
    let totalManagerDeposits = 0;
    let totalManagerExpenses = 0;
    let totalMemberExtras = 0;

    const perMemberDeposit = {};
    const perMemberExtra = {};

    tour.members.forEach((m) => {
        perMemberDeposit[m.id] = 0;
        perMemberExtra[m.id] = 0;
    });

    tour.entries.forEach((entry) => {
        const amt = Number(entry.amount) || 0;
        if (entry.entryType === "deposit") {
            totalManagerDeposits += amt;
            if (perMemberDeposit[entry.memberId] !== undefined) {
                perMemberDeposit[entry.memberId] += amt;
            }
        } else if (entry.entryType === "expense") {
            totalManagerExpenses += amt;
        } else if (entry.entryType === "member_extra") {
            totalMemberExtras += amt;
            if (perMemberExtra[entry.memberId] !== undefined) {
                perMemberExtra[entry.memberId] += amt;
            }
        }
    });

    const memberCount = tour.members.length || 1;
    const grandTotalCollected = totalManagerDeposits + totalMemberExtras;
    const grandTotalExpense = totalManagerExpenses + totalMemberExtras;
    const managerStockInHand = totalManagerDeposits - totalManagerExpenses;
    const perPersonEqualShare = grandTotalExpense / memberCount;

    return {
        totalManagerDeposits,
        totalManagerExpenses,
        totalMemberExtras,
        grandTotalCollected,
        grandTotalExpense,
        managerStockInHand,
        perPersonEqualShare,
        perMemberDeposit,
        perMemberExtra
    };
}

window.openTourPortal = function (tourId) {
    activeTourId = tourId;
    const tour = appData.tours.find((t) => t.id === tourId);
    if (!tour) return;

    document.getElementById("toursListView").hidden = true;
    document.getElementById("tourDetailView").hidden = false;

    renderTourDetail(tour);
};

document.getElementById("backToToursBtn").addEventListener("click", goHome);

function renderTourDetail(tour) {
    const stats = calculateTourStats(tour);

    document.getElementById("detailTourTitle").textContent = tour.name;
    document.getElementById("detailTourMeta").textContent = `${tour.members.length} Team Members • Offline Cost Sheet`;

    document.getElementById("tourTotalDeposit").textContent = formatCurrency(stats.grandTotalCollected);
    document.getElementById("tourTotalExpense").textContent = formatCurrency(stats.grandTotalExpense);
    document.getElementById("tourPerPersonShare").textContent = `Per person share: ${formatCurrency(stats.perPersonEqualShare)}`;
    document.getElementById("tourMemberCountCard").textContent = tour.members.length;

    const stockEl = document.getElementById("tourManagerStock");
    stockEl.textContent = formatCurrency(stats.managerStockInHand);
    stockEl.style.color = stats.managerStockInHand < 0 ? "var(--red)" : "var(--blue)";

    // Render Member-wise Summary
    const membersSummaryEl = document.getElementById("tourMembersSummaryList");
    membersSummaryEl.innerHTML = tour.members.map((m) => {
        const dep = stats.perMemberDeposit[m.id] || 0;
        const ext = stats.perMemberExtra[m.id] || 0;
        const totalContributed = dep + ext;
        const diff = totalContributed - stats.perPersonEqualShare;

        const diffBadge = diff > 0.5
            ? `<span class="ledger-amount plus">বেশি দিয়েছে: +${formatCurrency(diff)} (পাবে)</span>`
            : diff < -0.5
            ? `<span class="ledger-amount minus">কম দিয়েছে: -${formatCurrency(Math.abs(diff))} (দেবে)</span>`
            : `<span style="color:var(--purple); font-weight:700; font-size:13px;">✓ সমান (৳ 0.00)</span>`;

        return `
            <div class="tour-member-row">
                <div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <h4 style="font-size:15px;">${escapeHTML(m.name)}</h4>
                        ${tour.members.length > 1 ? `<button type="button" class="mini-icon-btn del" onclick="removeTourMember('${m.id}')" title="Remove Member">✕</button>` : ""}
                    </div>
                    <div class="tour-member-stats">
                        <span>জমা: <strong>${formatCurrency(dep)}</strong></span>
                        <span>পকেট খরচ: <strong>${formatCurrency(ext)}</strong></span>
                        <span>মোট দিয়েছে: <strong>${formatCurrency(totalContributed)}</strong></span>
                    </div>
                </div>
                <div>${diffBadge}</div>
            </div>
        `;
    }).join("");

    // Render History Log
    const historyEl = document.getElementById("tourHistoryList");
    if (tour.entries.length === 0) {
        historyEl.innerHTML = `<p style="color:var(--muted); font-size:13px;">No deposits or expenses recorded yet.</p>`;
    } else {
        historyEl.innerHTML = tour.entries.map((entry) => {
            const member = tour.members.find((m) => m.id === entry.memberId);
            const memberName = member ? member.name : "Member";

            let badgeText = "";
            let amountClass = "plus";
            let prefix = "+";

            if (entry.entryType === "deposit") {
                badgeText = `Deposit by ${escapeHTML(memberName)}`;
                amountClass = "plus";
                prefix = "+";
            } else if (entry.entryType === "expense") {
                badgeText = `Fund Expense (Manager)`;
                amountClass = "minus";
                prefix = "-";
            } else {
                badgeText = `Pocket Expense by ${escapeHTML(memberName)}`;
                amountClass = "settled";
                prefix = "★";
            }

            return `
                <div class="ledger-row">
                    <div class="ledger-left">
                        <h4>${escapeHTML(entry.description)}</h4>
                        <p>${badgeText} • ${formatDate(entry.createdAt)}</p>
                    </div>
                    <div class="ledger-right">
                        <div class="ledger-amount ${amountClass}">${prefix} ${formatCurrency(entry.amount)}</div>
                        <div class="entry-admin-actions">
                            <button type="button" class="mini-icon-btn" onclick="openEditEntryModal('${entry.id}')">✎ Edit</button>
                            <button type="button" class="mini-icon-btn del" onclick="deleteTourEntry('${entry.id}')">🗑 Delete</button>
                        </div>
                    </div>
                </div>
            `;
        }).join("");
    }
}

// ==========================================
// MANAGER ENTRY (ADD / EDIT / DELETE)
// ==========================================
document.getElementById("openManagerEntryBtn").addEventListener("click", () => {
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;

    const select = document.getElementById("entryMemberSelect");
    select.innerHTML = tour.members.map((m) => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join("");

    document.getElementById("managerEntryForm").reset();
    window.toggleMemberSelect();
    document.getElementById("managerEntryModal").hidden = false;
});

window.toggleMemberSelect = function () {
    const type = document.querySelector('input[name="tourEntryType"]:checked').value;
    const group = document.getElementById("entryMemberGroup");
    const label = document.getElementById("entryMemberLabel");

    if (type === "expense") {
        group.hidden = true;
    } else {
        group.hidden = false;
        label.textContent = type === "deposit" ? "Who Deposited the Money?" : "Who Paid From Pocket?";
    }
};

document.getElementById("managerEntryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;

    const entryType = document.querySelector('input[name="tourEntryType"]:checked').value;
    const memberId = entryType === "expense" ? null : document.getElementById("entryMemberSelect").value;
    const amount = parseFloat(document.getElementById("tourEntryAmount").value);
    const description = document.getElementById("tourEntryNote").value.trim();

    if (isNaN(amount) || amount <= 0 || !description) return;

    tour.entries.unshift({
        id: generateId("ent"),
        entryType,
        memberId,
        amount,
        description,
        createdAt: new Date().toISOString()
    });

    saveData();
    closeModal("managerEntryModal");
    renderTourDetail(tour);
});

window.openEditEntryModal = function (entryId) {
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;
    const entry = tour.entries.find((en) => en.id === entryId);
    if (!entry) return;

    document.getElementById("editEntryIdInput").value = entry.id;
    document.getElementById("editEntryAmountInput").value = entry.amount;
    document.getElementById("editEntryDescInput").value = entry.description;

    const memberGroup = document.getElementById("editMemberGroup");
    const memberSelect = document.getElementById("editEntryMemberSelect");

    if (entry.entryType === "expense") {
        memberGroup.hidden = true;
    } else {
        memberGroup.hidden = false;
        memberSelect.innerHTML = tour.members.map((m) =>
            `<option value="${m.id}" ${m.id === entry.memberId ? "selected" : ""}>${escapeHTML(m.name)}</option>`
        ).join("");
    }

    document.getElementById("editTourEntryModal").hidden = false;
};

document.getElementById("editTourEntryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;

    const entryId = document.getElementById("editEntryIdInput").value;
    const entry = tour.entries.find((en) => en.id === entryId);
    if (!entry) return;

    const newAmount = parseFloat(document.getElementById("editEntryAmountInput").value);
    const newDesc = document.getElementById("editEntryDescInput").value.trim();

    if (isNaN(newAmount) || newAmount <= 0 || !newDesc) return;

    entry.amount = newAmount;
    entry.description = newDesc;
    if (entry.entryType !== "expense") {
        entry.memberId = document.getElementById("editEntryMemberSelect").value;
    }

    saveData();
    closeModal("editTourEntryModal");
    renderTourDetail(tour);
});

window.deleteTourEntry = function (entryId) {
    if (!confirm("Delete this record permanently?")) return;
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;

    tour.entries = tour.entries.filter((en) => en.id !== entryId);
    saveData();
    renderTourDetail(tour);
};

// ==========================================
// ADD / REMOVE MEMBER & DELETE TOUR
// ==========================================
document.getElementById("openAddMemberBtn").addEventListener("click", () => {
    document.getElementById("addMemberForm").reset();
    document.getElementById("addMemberModal").hidden = false;
});

document.getElementById("addMemberForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const tour = appData.tours.find((t) => t.id === activeTourId);
    const name = document.getElementById("newMemberNameInput").value.trim();
    if (!tour || !name) return;

    tour.members.push({ id: generateId("mem"), name });
    saveData();
    closeModal("addMemberModal");
    renderTourDetail(tour);
});

window.removeTourMember = function (memberId) {
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;

    const hasEntries = tour.entries.some((en) => en.memberId === memberId);
    if (hasEntries) {
        alert("Cannot remove this member because they already have deposit/expense records. Delete their records first.");
        return;
    }

    if (confirm("Remove this member from the tour?")) {
        tour.members = tour.members.filter((m) => m.id !== memberId);
        saveData();
        renderTourDetail(tour);
    }
};

document.getElementById("deleteTourBtn").addEventListener("click", () => {
    if (!confirm("Are you sure you want to delete this entire tour cost sheet?")) return;
    appData.tours = appData.tours.filter((t) => t.id !== activeTourId);
    saveData();
    goHome();
});

// ==========================================
// WHATSAPP SUMMARY COPY & CSV EXPORT
// ==========================================
document.getElementById("copyTourWhatsAppBtn").addEventListener("click", async () => {
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;
    const stats = calculateTourStats(tour);

    let text = `🧭 *${tour.name} - Tour Cost Summary*\n`;
    text += `👥 Members: ${tour.members.length}\n`;
    text += `💰 Total Collected: ${formatCurrency(stats.grandTotalCollected)}\n`;
    text += `🧾 Total Expense: ${formatCurrency(stats.grandTotalExpense)}\n`;
    text += `⚖️ Per Person Share: ${formatCurrency(stats.perPersonEqualShare)}\n`;
    text += `💼 Manager Cash in Hand: ${formatCurrency(stats.managerStockInHand)}\n\n`;
    text += `📊 *Member-wise Settlement:*\n`;

    tour.members.forEach((m) => {
        const paid = (stats.perMemberDeposit[m.id] || 0) + (stats.perMemberExtra[m.id] || 0);
        const diff = paid - stats.perPersonEqualShare;
        const status = diff > 0.5
            ? `পাবে +${formatCurrency(diff)}`
            : diff < -0.5
            ? `দেবে -${formatCurrency(Math.abs(diff))}`
            : `সমান (৳ 0.00)`;
        text += `• ${m.name}: দিয়েছে ${formatCurrency(paid)} → *${status}*\n`;
    });

    try {
        await navigator.clipboard.writeText(text);
        alert("Tour summary copied! You can now paste it directly into WhatsApp/Messenger.");
    } catch (err) {
        alert("Failed to copy summary.");
    }
});

document.getElementById("exportTourCsvBtn").addEventListener("click", () => {
    const tour = appData.tours.find((t) => t.id === activeTourId);
    if (!tour) return;
    const stats = calculateTourStats(tour);

    let csv = "\uFEFF"; // UTF-8 BOM for Bangla support in Excel
    csv += `Tour Name,${tour.name}\n`;
    csv += `Total Collected,${stats.grandTotalCollected}\n`;
    csv += `Total Expense,${stats.grandTotalExpense}\n`;
    csv += `Per Person Share,${stats.perPersonEqualShare.toFixed(2)}\n`;
    csv += `Manager Cash In Hand,${stats.managerStockInHand}\n\n`;

    csv += "MEMBER SUMMARY\n";
    csv += "Member Name,Deposit,Pocket Expense,Total Contributed,Balance (+Receive / -Pay)\n";
    tour.members.forEach((m) => {
        const dep = stats.perMemberDeposit[m.id] || 0;
        const ext = stats.perMemberExtra[m.id] || 0;
        const total = dep + ext;
        const diff = (total - stats.perPersonEqualShare).toFixed(2);
        csv += `"${m.name}",${dep},${ext},${total},${diff}\n`;
    });

    csv += "\nTRANSACTION LOG\n";
    csv += "Date,Type,Member,Description,Amount\n";
    tour.entries.forEach((en) => {
        const member = tour.members.find((m) => m.id === en.memberId);
        const mName = en.entryType === "expense" ? "Manager Fund" : (member ? member.name : "Member");
        csv += `"${formatDate(en.createdAt)}",${en.entryType},"${mName}","${en.description.replace(/"/g, '""')}",${en.amount}\n`;
    });

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tour.name.replace(/\s+/g, "_")}_CostSheet.csv`;
    a.click();
    URL.revokeObjectURL(url);
});

// ==========================================
// JSON BACKUP & RESTORE
// ==========================================
document.getElementById("backupBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(appData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TourLedger_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
});

document.getElementById("restoreBtn").addEventListener("click", () => {
    document.getElementById("restoreFileInput").click();
});

document.getElementById("restoreFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const imported = JSON.parse(event.target.result);
            if (imported && Array.isArray(imported.tours)) {
                appData = imported;
                saveData();
                goHome();
                alert("Backup restored successfully!");
            } else {
                alert("Invalid backup file format.");
            }
        } catch (err) {
            alert("Error reading backup file.");
        }
    };
    reader.readAsText(file);
    e.target.value = "";
});

// INITIALIZE
renderToursList();