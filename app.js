// ======================
// Personal Finance Dashboard (JS puro)
// LocalStorage + filtros + CSV + Chart.js
// + UI polish (toast, icons)
// + Sidebar mobile overlay (responsive)
// ======================

const STORAGE_KEY = "findash.transactions.v1";

let transactions = [];
let chartInstance = null;

// ---------- Utils ----------
function formatBRL(value) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function categoryIcon(category) {
  const c = String(category || "").toLowerCase();
  if (c.includes("aliment")) return "🍔";
  if (c.includes("transp")) return "🚌";
  if (c.includes("lazer")) return "🎮";
  if (c.includes("morad")) return "🏠";
  if (c.includes("saúd") || c.includes("saude")) return "🩺";
  if (c.includes("educ")) return "📚";
  return "🧾";
}

function showToast(message) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("is-show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("is-show"), 1600);
}

function escapeCSV(value) {
  const s = String(value ?? "");
  if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseAmountBR(valueStr) {
  const s = String(valueStr).trim();
  if (!s) return NaN;

  let cleaned = s.replace(/\s/g, "").replace(/^R\$\s?/, "");

  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    cleaned = cleaned.replace(",", ".");
  }

  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function getMonthKey(dateStr) {
  return String(dateStr).slice(0, 7);
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function currentMonthISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

// ---------- Theme ----------
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);

  const pressed = theme === "dark";
  const btn = document.getElementById("btnTheme");
  if (btn) btn.setAttribute("aria-pressed", String(pressed));
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  setTheme(current === "light" ? "dark" : "light");
}

// ---------- Modal ----------
function openModal() {
  const modal = document.getElementById("modal");
  if (!modal) return;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  const desc = document.getElementById("desc");
  if (desc) desc.focus();
}

function closeModal() {
  const modal = document.getElementById("modal");
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
}

// ---------- Storage ----------
function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

// ---------- Filters ----------
function getActiveFilters() {
  const monthEl = document.getElementById("monthPicker");
  const searchEl = document.getElementById("search");
  const typeEl = document.getElementById("typeFilter");

  const month = (monthEl && monthEl.value) ? monthEl.value : currentMonthISO();
  const q = (searchEl && searchEl.value ? searchEl.value : "").trim().toLowerCase();
  const type = typeEl ? typeEl.value : "all"; // all | income | expense

  return { month, q, type };
}

function applyFilters(list) {
  const { month, q, type } = getActiveFilters();

  return list
    .filter((tx) => getMonthKey(tx.date) === month)
    .filter((tx) => {
      if (!q) return true;
      return (
        String(tx.description).toLowerCase().includes(q) ||
        String(tx.category).toLowerCase().includes(q)
      );
    })
    .filter((tx) => {
      if (type === "all") return true;
      return tx.type === type;
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// ---------- Render KPI ----------
function renderKPIs(filtered) {
  const income = filtered
    .filter((t) => t.type === "income")
    .reduce((acc, t) => acc + t.amount, 0);

  const expense = filtered
    .filter((t) => t.type === "expense")
    .reduce((acc, t) => acc + t.amount, 0);

  const totalExpense = expense;
  const balance = income - totalExpense;

  const elIncome = document.getElementById("kpiIncome");
  const elExpense = document.getElementById("kpiExpense");
  const elBalance = document.getElementById("kpiBalance");
  const elCount = document.getElementById("kpiCount");
  const elMeta = document.getElementById("kpiBalanceMeta");

  if (elIncome) elIncome.textContent = formatBRL(income);
  if (elExpense) elExpense.textContent = formatBRL(totalExpense);
  if (elBalance) elBalance.textContent = formatBRL(balance);
  if (elCount) elCount.textContent = String(filtered.length);

  if (elMeta) {
    if (filtered.length === 0) elMeta.textContent = "Atualize adicionando transações";
    else if (balance > 0) elMeta.textContent = "Você está no positivo 👍";
    else if (balance < 0) elMeta.textContent = "Atenção: saldo negativo ⚠️";
    else elMeta.textContent = "Saldo zerado";
  }

  if (elBalance) {
    elBalance.style.color =
      balance > 0 ? "var(--success)" : balance < 0 ? "var(--danger)" : "var(--text)";
  }
}

// ---------- Render Table ----------
function renderTable(filtered) {
  const tbody = document.getElementById("txBody");
  if (!tbody) return;

  tbody.innerHTML = "";

  if (filtered.length === 0) {
    const tr = document.createElement("tr");
    tr.className = "empty-row";
    tr.innerHTML = `
      <td colspan="5">
        <div class="empty-state">
          <div class="empty-state__emoji">📭</div>
          <strong>Nenhuma transação encontrada</strong>
          <div>Troque o mês/filtros ou adicione uma nova transação.</div>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
    return;
  }

  for (const tx of filtered) {
    const tr = document.createElement("tr");

    const valueSigned = tx.type === "income" ? tx.amount : -tx.amount;
    const valueText = formatBRL(valueSigned);

    const badge =
      tx.type === "income"
        ? `<span class="badge badge--income"><span class="badge__dot"></span>Entrada</span>`
        : `<span class="badge badge--expense"><span class="badge__dot"></span>Saída</span>`;

    const tag = `
      <span class="tag">
        <span class="tag__icon" aria-hidden="true">${categoryIcon(tx.category)}</span>
        ${tx.category}
      </span>
    `;

    tr.innerHTML = `
      <td>
        <div style="display:grid; gap:6px">
          <strong>${tx.description}</strong>
          <div style="display:flex; gap:8px; flex-wrap:wrap">${badge}</div>
        </div>
      </td>
      <td>${tag}</td>
      <td class="mono">${String(tx.date).split("-").reverse().join("/")}</td>
      <td class="right mono" style="font-weight:800; color:${tx.type === "income" ? "var(--success)" : "var(--danger)"}">
        ${valueText}
      </td>
      <td class="right">
        <button class="btn btn--ghost" data-action="delete" data-id="${tx.id}" type="button">Excluir</button>
      </td>
    `;

    tbody.appendChild(tr);
  }

  tbody.querySelectorAll('button[data-action="delete"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      deleteTransaction(id);
      showToast("Transação removida 🗑️");
    });
  });
}

// ---------- Category Summary ----------
function computeCategoryTotals(filtered) {
  const map = new Map();
  for (const tx of filtered) {
    if (tx.type !== "expense") continue;
    map.set(tx.category, (map.get(tx.category) || 0) + tx.amount);
  }
  return [...map.entries()]
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
}

function renderBreakdown(filtered) {
  const list = document.getElementById("breakdownList");
  if (!list) return;

  list.innerHTML = "";
  const totals = computeCategoryTotals(filtered);

  if (totals.length === 0) {
    const li = document.createElement("li");
    li.className = "breakdown__item";
    li.innerHTML = `
      <span class="dot" aria-hidden="true"></span>
      <span class="breakdown__name">Sem despesas no período</span>
      <span class="breakdown__value">—</span>
    `;
    list.appendChild(li);
    return;
  }

  for (const item of totals.slice(0, 6)) {
    const li = document.createElement("li");
    li.className = "breakdown__item";
    li.innerHTML = `
      <span class="dot" aria-hidden="true"></span>
      <span class="breakdown__name">
        ${categoryIcon(item.category)} ${item.category}
      </span>
      <span class="breakdown__value mono">${formatBRL(item.total)}</span>
    `;
    list.appendChild(li);
  }
}

// ---------- Chart.js ----------
function renderChart(filtered) {
  const totals = computeCategoryTotals(filtered);
  const hasData = totals.length > 0;

  const empty = document.getElementById("chartEmpty");
  if (empty) empty.style.display = hasData ? "none" : "grid";

  const canvas = document.getElementById("chartCategories");
  if (!canvas) return;

  if (!hasData) {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
    return;
  }

  const labels = totals.map((t) => t.category);
  const data = totals.map((t) => t.total);

  const config = {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            label: (context) => `${context.label}: ${formatBRL(context.parsed)}`,
          },
        },
      },
    },
  };

  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(canvas, config);
}

// ---------- Main render ----------
function render() {
  const filtered = applyFilters(transactions);
  renderKPIs(filtered);
  renderTable(filtered);
  renderBreakdown(filtered);
  renderChart(filtered);
}

// ---------- Actions ----------
function addTransaction({ description, amount, category, date, type }) {
  const tx = {
    id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
    description,
    amount, // sempre positivo
    category,
    date, // YYYY-MM-DD
    type, // income | expense
  };

  transactions.push(tx);
  saveTransactions();
  render();
  showToast("Transação salva ✅");
}

function deleteTransaction(id) {
  transactions = transactions.filter((t) => String(t.id) !== String(id));
  saveTransactions();
  render();
}

function clearAll() {
  const ok = confirm("Tem certeza que deseja apagar TODOS os dados salvos localmente?");
  if (!ok) return;

  transactions = [];
  saveTransactions();
  render();
  showToast("Dados apagados");
}

function exportCSV() {
  const filtered = applyFilters(transactions);

  if (filtered.length === 0) {
    alert("Sem transações para exportar nesse filtro.");
    return;
  }

  const header = ["descricao", "categoria", "data", "tipo", "valor"].join(";");
  const lines = filtered.map((tx) => {
    const signed = tx.type === "income" ? tx.amount : -tx.amount;
    return [
      escapeCSV(tx.description),
      escapeCSV(tx.category),
      escapeCSV(tx.date),
      escapeCSV(tx.type),
      escapeCSV(String(signed).replace(".", ",")),
    ].join(";");
  });

  const csv = [header, ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;

  const { month } = getActiveFilters();
  a.download = `transacoes_${month}.csv`;

  document.body.appendChild(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);
  showToast("CSV exportado 📄");
}

// ---------- Sidebar mobile (overlay) ----------
function setupMobileSidebar() {
  const sidebar = document.querySelector(".sidebar");
  const btnBurger = document.getElementById("btnBurger");

  // Se não existir (outra página / layout), não quebra
  if (!sidebar || !btnBurger) return;

  // Cria overlay (uma vez)
  let overlay = document.querySelector(".sidebar-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "sidebar-overlay";
    document.body.appendChild(overlay);
  }

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  btnBurger.addEventListener("click", () => {
    sidebar.classList.contains("is-open") ? closeSidebar() : openSidebar();
  });

  overlay.addEventListener("click", closeSidebar);

  sidebar.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeSidebar));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && sidebar.classList.contains("is-open")) closeSidebar();
  });
}

// ---------- Init ----------
(function init() {
  // Tema (carrega salvo)
  const savedTheme = localStorage.getItem("theme");
  if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);

  const btnTheme = document.getElementById("btnTheme");
  if (btnTheme) btnTheme.addEventListener("click", toggleTheme);

  // Month picker default
  const monthPicker = document.getElementById("monthPicker");
  if (monthPicker) {
    monthPicker.value = currentMonthISO();
    monthPicker.addEventListener("change", render);
  }

  // Search + type filter
  const search = document.getElementById("search");
  if (search) search.addEventListener("input", render);

  const typeFilter = document.getElementById("typeFilter");
  if (typeFilter) typeFilter.addEventListener("change", render);

  // Modal open
  const btnAdd = document.getElementById("btnAdd");
  if (btnAdd) {
    btnAdd.addEventListener("click", () => {
      const dateEl = document.getElementById("date");
      if (dateEl && !dateEl.value) dateEl.value = todayISO();
      openModal();
    });
  }

  // Modal close
  const btnClose = document.getElementById("btnClose");
  const btnCancel = document.getElementById("btnCancel");
  const modalOverlay = document.getElementById("modalOverlay");

  if (btnClose) btnClose.addEventListener("click", closeModal);
  if (btnCancel) btnCancel.addEventListener("click", closeModal);
  if (modalOverlay) modalOverlay.addEventListener("click", closeModal);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  // Form submit
  const form = document.getElementById("txForm");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();

      const desc = document.getElementById("desc").value.trim();
      const category = document.getElementById("category").value;
      const date = document.getElementById("date").value;
      const amountRaw = document.getElementById("amount").value;
      const type = document.querySelector('input[name="type"]:checked').value;

      const amount = parseAmountBR(amountRaw);

      if (!desc) return alert("Informe a descrição.");
      if (!date) return alert("Informe a data.");
      if (!Number.isFinite(amount) || amount <= 0) return alert("Informe um valor válido maior que 0.");

      addTransaction({ description: desc, amount, category, date, type });

      // reset parcial
      e.target.reset();
      document.querySelector('input[name="type"][value="income"]').checked = true;
      document.getElementById("date").value = date; // mantém a data
      closeModal();
    });
  }

  // Export / Clear
  const btnExport = document.getElementById("btnExport");
  if (btnExport) btnExport.addEventListener("click", exportCSV);

  const btnClear = document.getElementById("btnClear");
  if (btnClear) btnClear.addEventListener("click", clearAll);

  // Sidebar mobile
  setupMobileSidebar();

  // Carrega dados
  transactions = loadTransactions();

  // Render inicial
  render();

    // ===== Fix: ao redimensionar, recalcula layout e força Chart.js a se ajustar =====
  let lastBreakpoint = getBreakpoint();

  function getBreakpoint() {
    // mesmos "níveis" que você usa no CSS (600 e 860)
    if (window.matchMedia("(max-width: 600px)").matches) return "sm";
    if (window.matchMedia("(max-width: 860px)").matches) return "md";
    return "lg";
  }

  function debounce(fn, wait = 150) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }

  const handleResize = debounce(() => {
    const now = getBreakpoint();

    // Se mudou de faixa (lg -> md -> sm), re-render geral
    if (now !== lastBreakpoint) {
      lastBreakpoint = now;

      // Fecha sidebar e libera scroll se trocar de modo
      const sidebar = document.querySelector(".sidebar");
      const overlay = document.querySelector(".sidebar-overlay");
      if (sidebar) sidebar.classList.remove("is-open");
      if (overlay) overlay.classList.remove("is-open");
      document.body.style.overflow = "";

      // Re-render geral (tabela/kpis)
      render();

      // Chart.js às vezes precisa de resize explícito após mudança de layout
      if (chartInstance) {
        chartInstance.resize();
        chartInstance.update();
      }
      return;
    }

    // Mesmo breakpoint, mas ainda assim ajuda o Chart se o usuário só "esticou um pouco"
    if (chartInstance) {
      chartInstance.resize();
      chartInstance.update();
    }
  }, 200);

  window.addEventListener("resize", handleResize);
  window.addEventListener("orientationchange", handleResize);
})();
