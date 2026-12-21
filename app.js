/* =========================================================
   FLUTURE SEMIJOIAS — CONTROLE FINANCEIRO (app.js)
   Dados salvos no navegador (localStorage) + Backup JSON/CSV
   ========================================================= */

const LS_KEY = "fluture_db_v1";

const brl = v =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const pct = v =>
  (Number(v) || 0).toFixed(2).replace(".", ",") + "%";

const hojeISO = () => new Date().toISOString().slice(0, 10);

let db = {
  pecas: [],
  vendas: [],
  lotes: [],
  custos: [],
  config: {
    Pix: 0,
    "Cartão": 3,
    Link: 3.5,
    Dinheiro: 0,
    embalagemPadrao: 0
  }
};

function salvar() {
  localStorage.setItem(LS_KEY, JSON.stringify(db));
  renderTudo();
}

function carregar() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      db = { ...db, ...parsed };
      db.config = {
        Pix: 0,
        "Cartão": 3,
        Link: 3.5,
        Dinheiro: 0,
        embalagemPadrao: 0,
        ...(parsed.config || {})
      };
    }
  } catch (e) {
    console.warn("Erro ao carregar dados:", e);
  }
}

/* ====== ABAS ====== */
function initTabs() {
  document.querySelectorAll(".tabs button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
      btn.classList.add("active");
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add("active");
    });
  });
}

/* ====== REGRAS DE CUSTO ====== */
function fretePorPeca(loteId) {
  const l = db.lotes.find(x => x.id === loteId);
  if (!l || !l.qtd) return 0;
  return (Number(l.frete) || 0) / Number(l.qtd);
}

function custoRealPeca(p) {
  return (Number(p.custo) || 0) + fretePorPeca(p.loteId);
}

function pecaVendida(pecaId) {
  return db.vendas.some(v => v.pecaId === pecaId);
}

/* ====== FORMULÁRIOS ====== */
function initForms() {
  // Peça
  document.getElementById("form-peca").addEventListener("submit", e => {
    e.preventDefault();
    const codigo = document.getElementById("peca-codigo").value.trim().toUpperCase();
    if (!codigo) return alert("Informe o código.");
    if (db.pecas.some(p => p.codigo === codigo)) {
      return alert("Já existe uma peça com esse código.");
    }
    db.pecas.push({
      id: Date.now().toString(),
      codigo,
      nome: document.getElementById("peca-nome").value.trim(),
      custo: Number(document.getElementById("peca-custo").value) || 0,
      preco: Number(document.getElementById("peca-preco").value) || 0,
      loteId: document.getElementById("peca-lote").value || null,
      dataCompra: document.getElementById("peca-data")?.value || hojeISO()
    });
    e.target.reset();
    salvar();
  });

  // Lote
  document.getElementById("form-lote").addEventListener("submit", e => {
    e.preventDefault();
    db.lotes.push({
      id: Date.now().toString(),
      desc: document.getElementById("lote-desc").value.trim(),
      data: document.getElementById("lote-data").value,
      frete: Number(document.getElementById("lote-frete").value) || 0,
      qtd: Number(document.getElementById("lote-qtd").value) || 1
    });
    e.target.reset();
    document.getElementById("lote-data").value = hojeISO();
    salvar();
  });

  // Custo avulso
  document.getElementById("form-custo").addEventListener("submit", e => {
    e.preventDefault();
    db.custos.push({
      id: Date.now().toString(),
      data: document.getElementById("custo-data").value,
      tipo: document.getElementById("custo-tipo").value,
      desc: document.getElementById("custo-desc").value.trim(),
      valor: Number(document.getElementById("custo-valor").value) || 0
    });
    e.target.reset();
    document.getElementById("custo-data").value = hojeISO();
    salvar();
  });

  // Configurações
  document.getElementById("form-config").addEventListener("submit", e => {
    e.preventDefault();
    db.config = {
      Pix: Number(document.getElementById("taxa-Pix").value) || 0,
      "Cartão": Number(document.getElementById("taxa-Cartão").value) || 0,
      Link: Number(document.getElementById("taxa-Link").value) || 0,
      Dinheiro: Number(document.getElementById("taxa-Dinheiro").value) || 0,
      embalagemPadrao: Number(document.getElementById("config-embalagem").value) || 0
    };
    salvar();
    alert("Configurações salvas!");
  });

  // Modalidade -> taxa automática
  document.getElementById("venda-modalidade").addEventListener("change", e => {
    const mod = e.target.value;
    document.getElementById("venda-taxa").value = db.config[mod] ?? 0;
  });

  // Venda
  document.getElementById("form-venda").addEventListener("submit", e => {
    e.preventDefault();
    const pecaId = document.getElementById("venda-peca").value;
    const peca = db.pecas.find(p => p.id === pecaId);
    if (!peca) return alert("Selecione uma peça.");
    if (pecaVendida(pecaId)) return alert("Essa peça já foi vendida!");

    const valor = Number(document.getElementById("venda-valor").value) || 0;
    const taxa = Number(document.getElementById("venda-taxa").value) || 0;
    const embalagem = Number(document.getElementById("venda-embalagem").value) || 0;

    const custo = custoRealPeca(peca);
    const valorTaxa = valor * (taxa / 100);
    const lucroLiquido = valor - custo - valorTaxa - embalagem;

    db.vendas.push({
      id: Date.now().toString(),
      data: document.getElementById("venda-data").value,
      pecaId,
      pecaCodigo: peca.codigo,
      pecaNome: peca.nome,
      cliente: document.getElementById("venda-cliente").value.trim(),
      valor,
      modalidade: document.getElementById("venda-modalidade").value,
      taxa,
      embalagem,
      custoPeca: custo,
      valorTaxa,
      lucroLiquido
    });

    e.target.reset();
    document.getElementById("venda-data").value = hojeISO();
    document.getElementById("venda-embalagem").value = db.config.embalagemPadrao || 0;
    document.getElementById("venda-taxa").value =
      db.config[document.getElementById("venda-modalidade").value] ?? 0;
    salvar();
  });
}

/* ====== EXCLUIR ====== */
window.excluirItem = function (tipo, id) {
  if (!confirm("Tem certeza que deseja excluir este registro?")) return;
  if (tipo === "venda") db.vendas = db.vendas.filter(x => x.id !== id);
  if (tipo === "peca") db.pecas = db.pecas.filter(x => x.id !== id);
  if (tipo === "lote") db.lotes = db.lotes.filter(x => x.id !== id);
  if (tipo === "custo") db.custos = db.custos.filter(x => x.id !== id);
  salvar();
};

/* ====== RENDERIZAÇÃO ====== */
function renderTudo() {
  /* Selects */
  const selPeca = document.getElementById("venda-peca");
  selPeca.innerHTML = '<option value="">— escolha —</option>';
  db.pecas.forEach(p => {
    if (!pecaVendida(p.id)) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.codigo} — ${p.nome} (${brl(p.preco)})`;
      selPeca.appendChild(opt);
    }
  });

  const selLote = document.getElementById("peca-lote");
  selLote.innerHTML = '<option value="">— sem lote —</option>';
  db.lotes.forEach(l => {
    const opt = document.createElement("option");
    opt.value = l.id;
    opt.textContent = `${l.desc} (${l.data})`;
    selLote.appendChild(opt);
  });

  /* Config inputs */
  ["Pix", "Cartão", "Link", "Dinheiro"].forEach(m => {
    document.getElementById("taxa-" + m).value = db.config[m] ?? 0;
  });
  document.getElementById("config-embalagem").value = db.config.embalagemPadrao ?? 0;

  const modAtual = document.getElementById("venda-modalidade").value;
  document.getElementById("venda-taxa").value = db.config[modAtual] ?? 0;

  /* Tabela Peças */
  const tbPecas = document.querySelector("#tabela-pecas tbody");
  tbPecas.innerHTML = "";
  db.pecas.forEach(p => {
    const tr = document.createElement("tr");
    const vendida = pecaVendida(p.id);
    const nomeLote = p.loteId
      ? (db.lotes.find(l => l.id === p.loteId)?.desc || "")
      : "";
    tr.innerHTML = `
      <td>${p.codigo}</td>
      <td>${p.nome}${nomeLote ? `<br><small style="color:#666">Lote: ${nomeLote}</small>` : ""}</td>
      <td>${brl(p.custo)}</td>
      <td>${brl(p.preco)}</td>
      <td>${brl(custoRealPeca(p))}</td>
      <td><span class="badge ${vendida ? "badge-ok" : "badge-pend"}">${vendida ? "Vendida" : "Em estoque"}</span></td>
      <td class="acoes"><button onclick="excluirItem('peca','${p.id}')">🗑️</button></td>
    `;
    tbPecas.appendChild(tr);
  });

  /* Tabela Lotes */
  const tbLotes = document.querySelector("#tabela-lotes tbody");
  tbLotes.innerHTML = "";
  db.lotes.forEach(l => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${l.data}</td>
      <td>${l.desc}</td>
      <td>${brl(l.frete)}</td>
      <td>${l.qtd}</td>
      <td>${brl(l.frete / (l.qtd || 1))}</td>
      <td class="acoes"><button onclick="excluirItem('lote','${l.id}')">🗑️</button></td>
    `;
    tbLotes.appendChild(tr);
  });

  /* Tabela Custos */
  const tbCustos = document.querySelector("#tabela-custos tbody");
  tbCustos.innerHTML = "";
  db.custos.forEach(c => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${c.data}</td>
      <td>${c.tipo}</td>
      <td>${c.desc}</td>
      <td>${brl(c.valor)}</td>
      <td class="acoes"><button onclick="excluirItem('custo','${c.id}')">🗑️</button></td>
    `;
    tbCustos.appendChild(tr);
  });

  /* Tabela Vendas */
  const tbVendas = document.querySelector("#tabela-vendas tbody");
  tbVendas.innerHTML = "";
  let totValor = 0, totLucro = 0;

  db.vendas
    .slice()
    .sort((a, b) => (b.data || "").localeCompare(a.data || ""))
    .forEach(v => {
      totValor += v.valor;
      totLucro += v.lucroLiquido;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${v.data}</td>
        <td>${v.pecaCodigo}</td>
        <td>${v.pecaNome}</td>
        <td>${v.cliente}</td>
        <td>${brl(v.valor)}</td>
        <td>${v.modalidade}</td>
        <td>${pct(v.taxa)}</td>
        <td>${brl(v.embalagem)}</td>
        <td><strong>${brl(v.lucroLiquido)}</strong></td>
        <td class="acoes"><button onclick="excluirItem('venda','${v.id}')">🗑️</button></td>
      `;
      tbVendas.appendChild(tr);
    });

  document.getElementById("total-vendas-valor").textContent = brl(totValor);
  document.getElementById("total-vendas-lucro").textContent = brl(totLucro);

  /* KPIs Painel */
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);

  const lucroHoje = db.vendas.filter(v => v.data === hoje)
    .reduce((s, v) => s + v.lucroLiquido, 0);

  const lucroMes = db.vendas.filter(v => (v.data || "").startsWith(mesAtual))
    .reduce((s, v) => s + v.lucroLiquido, 0);

  const lucroTotal = db.vendas.reduce((s, v) => s + v.lucroLiquido, 0);
  const faturamento = db.vendas.reduce((s, v) => s + v.valor, 0);

  const custosAvulsos = db.custos.reduce((s, c) => s + c.valor, 0);
  const custosTotais = db.vendas.reduce(
    (s, v) => s + v.custoPeca + v.embalagem + (v.valor * v.taxa / 100),
    0
  ) + custosAvulsos;

  document.getElementById("kpi-hoje").textContent = brl(lucroHoje);
  document.getElementById("kpi-mes").textContent = brl(lucroMes);
  document.getElementById("kpi-total").textContent = brl(lucroTotal);
  document.getElementById("kpi-faturamento").textContent = brl(faturamento);
  document.getElementById("kpi-custos").textContent = brl(custosTotais);
  document.getElementById("kpi-margem").textContent = faturamento
    ? pct((lucroTotal / faturamento) * 100)
    : "0,00%";

  /* Últimas 5 vendas */
  const tbUlt = document.querySelector("#tabela-ultimas-vendas tbody");
  tbUlt.innerHTML = "";
  db.vendas
    .slice()
    .sort((a, b) => (b.data || "").localeCompare(a.data || ""))
    .slice(0, 5)
    .forEach(v => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${v.data}</td>
        <td>${v.pecaCodigo} — ${v.pecaNome}</td>
        <td>${v.cliente}</td>
        <td>${brl(v.valor)}</td>
        <td><strong>${brl(v.lucroLiquido)}</strong></td>
      `;
      tbUlt.appendChild(tr);
    });
}

/* ====== BACKUP ====== */
function initBackup() {
  document.getElementById("btn-export-json").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fluture-backup-${hojeISO()}.json`;
    a.click();
  });

  document.getElementById("input-import-json").addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (!imported || !Array.isArray(imported.pecas)) {
          throw new Error("Arquivo inválido");
        }
        db = { ...db, ...imported };
        salvar();
        alert("Backup importado com sucesso!");
      } catch (err) {
        alert("Erro ao importar backup: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("btn-export-csv").addEventListener("click", () => {
    const linhas = [
      ["Data", "Codigo", "Peca", "Cliente", "Valor", "Modalidade", "Taxa%", "Embalagem", "CustoPeca", "LucroLiquido"],
      ...db.vendas.map(v => [
        v.data,
        v.pecaCodigo,
        v.pecaNome,
        v.cliente,
        v.valor.toFixed(2).replace(".", ","),
        v.modalidade,
        String(v.taxa).replace(".", ","),
        v.embalagem.toFixed(2).replace(".", ","),
        v.custoPeca.toFixed(2).replace(".", ","),
        v.lucroLiquido.toFixed(2).replace(".", ",")
      ])
    ];
    const csv = linhas.map(l => l.join(";")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fluture-vendas-${hojeISO()}.csv`;
    a.click();
  });
}

/* ====== INICIALIZAÇÃO ====== */
function initDatasPadrao() {
  document.getElementById("venda-data").value = hojeISO();
  document.getElementById("lote-data").value = hojeISO();
  document.getElementById("custo-data").value = hojeISO();
  const emb = document.getElementById("venda-embalagem");
  if (emb) emb.value = db.config.embalagemPadrao || 0;
}

function initServiceWorker() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(err => {
        console.warn("Service Worker não registrado:", err);
      });
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  carregar();
  initTabs();
  initForms();
  initBackup();
  initDatasPadrao();
  renderTudo();
  initServiceWorker();
});

function salvar() {
  localStorage.setItem(LS_KEY, JSON.stringify(db));
  renderTudo();
  syncToCloud(); // ← adicionar esta linha
}
