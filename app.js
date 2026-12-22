/* =========================================================
   FLUTURE SEMIJOIAS — CONTROLE FINANCEIRO + NUVEM (app.js)
   Estoque por unidade + Aviso Inteligente de Nuvem (Opção B)
   ========================================================= */

/* ====== 1. CONFIGURAÇÃO DA NUVEM ====== */
const GAS_URL = "https://script.google.com/macros/s/AKfycbw9quotDRIT_9qerAIcLOyzESf46VbBj_NE1ceoUATUZ4656ALKiNSP1yGX7tciYC-2/exec";

/* ====== 2. CONSTANTES E HELPERS ====== */
const LS_KEY = "fluture_db_v1";
const SYNC_DEBOUNCE_MS = 1200;
const TEMPO_LIMITE_BOOT_MS = 3000; // se o download inicial demorar mais que isso, abre o modal

const brl = v =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const pct = v =>
  (Number(v) || 0).toFixed(2).replace(".", ",") + "%";

const hojeISO = () => new Date().toISOString().slice(0, 10);

/* Converte YYYY-MM-DD ou YYYY-MM-DDTHH:MM:SSZ para DD/MM/YYYY */
const formatarDataBR = (d) => {
  if (!d) return "";
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
};

/* Extrai YYYY-MM de uma data (aceita ISO completa) */
const anoMes = (d) => {
  if (!d) return "";
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : "";
};

const nomeMesAno = ym => {
  if (!ym || ym === "todos") return "Todos os meses";
  const [ano, mes] = ym.split("-");
  const meses = [
    "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
    "Jul", "Ago", "Set", "Out", "Nov", "Dez"
  ];
  return `${meses[Number(mes) - 1]}/${ano}`;
};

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

let filtroMesAtual = "todos";
let syncTimer = null;
let nuvemOnline = false;

/* Controle do boot / aviso inteligente */
let bootEmAndamento = false;
let bootConcluido = false;
let bootSucesso = false;
let modalAberto = false;
let modalFoiIgnoradoNestaSessao = false;

/* ====== 3. PERSISTÊNCIA LOCAL ====== */
function salvarLocal() {
  localStorage.setItem(LS_KEY, JSON.stringify(db));
  renderTudo();
}

function carregarLocal() {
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
    console.warn("Erro ao carregar dados locais:", e);
  }
}

function salvar() {
  salvarLocal();
  agendarSyncNuvem();
}

/* ====== 4. STATUS DA NUVEM + BANNER / MODAL ====== */
function setStatusNuvem(estado, texto) {
  const dot = document.getElementById("cloud-dot");
  const txt = document.getElementById("cloud-text");
  const box = document.getElementById("cloud-status");
  if (!dot || !txt || !box) return;

  dot.className = "dot " + estado;
  txt.textContent = texto;
  box.title = texto;
  nuvemOnline = estado === "ok";
}

function mostrarBannerNuvem(texto) {
  const banner = document.getElementById("banner-nuvem");
  const txt = document.getElementById("banner-nuvem-texto");
  if (!banner || !txt) return;
  txt.textContent = texto;
  banner.classList.remove("hidden");
}

function esconderBannerNuvem() {
  const banner = document.getElementById("banner-nuvem");
  if (!banner) return;
  banner.classList.add("hidden");
}

function abrirModalNuvem(msg) {
  if (modalAberto || modalFoiIgnoradoNestaSessao) return;
  const modal = document.getElementById("modal-nuvem");
  const msgEl = document.getElementById("modal-nuvem-msg");
  if (!modal) return;

  if (msgEl && msg) msgEl.textContent = msg;
  modal.classList.remove("hidden");
  modalAberto = true;
}

function fecharModalNuvem() {
  const modal = document.getElementById("modal-nuvem");
  if (!modal) return;
  modal.classList.add("hidden");
  modalAberto = false;
}

/* ====== 5. REGRAS DE CUSTO, MARKUP E MARGEM ====== */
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

function calcularMarkup(valorVenda, custoReal) {
  const custo = Number(custoReal) || 0;
  if (custo <= 0) return null;
  return (((Number(valorVenda) || 0) - custo) / custo) * 100;
}

function calcularMargemLiquida(lucroLiquido, valorVenda) {
  const valor = Number(valorVenda) || 0;
  if (valor <= 0) return null;
  return ((Number(lucroLiquido) || 0) / valor) * 100;
}

function classeMargem(valorPct) {
  if (valorPct === null || isNaN(valorPct)) return "";
  if (valorPct < 30) return "margem-baixa";
  if (valorPct < 50) return "margem-media";
  return "margem-alta";
}

/* Gera um ID interno sequencial (#0001, #0002...) */
function gerarIdInterno() {
  const maxId = db.pecas.reduce((max, p) => {
    const n = parseInt(String(p.id || "0").replace(/\D/g, ""), 10) || 0;
    return n > max ? n : max;
  }, 0);
  return String(maxId + 1).padStart(4, "0");
}

/* ====== 6. ABAS ====== */
function initTabs() {
  document.querySelectorAll(".tabs button").forEach(btn => {
    btn.addEventListener("click", () => {
      if (bootEmAndamento && !bootConcluido) {
        // Tentou interagir antes do download terminar -> avisa
        abrirModalNuvem("Os dados mais recentes da nuvem ainda estão sendo verificados. Recomendamos aguardar ou clicar em Baixar agora.");
        return;
      }
      document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
      btn.classList.add("active");
      const alvo = document.getElementById(btn.dataset.tab);
      if (alvo) alvo.classList.add("active");
    });
  });
}

/* ====== 7. FORMULÁRIOS ====== */
function initForms() {
  /* Peça */
  document.getElementById("form-peca").addEventListener("submit", e => {
    e.preventDefault();
    if (bootEmAndamento && !bootConcluido) {
      abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de lançar dados novos.");
      return;
    }
    const codigo = document.getElementById("peca-codigo").value.trim().toUpperCase();
    const nome = document.getElementById("peca-nome").value.trim();
    const custo = Number(document.getElementById("peca-custo").value) || 0;
    const preco = Number(document.getElementById("peca-preco").value) || 0;
    const qtd = Math.max(1, parseInt(document.getElementById("peca-qtd").value, 10) || 1);
    const loteId = document.getElementById("peca-lote").value || null;
    const dataCompra = document.getElementById("peca-data").value || hojeISO();

    if (!codigo) return alert("Informe o código da peça.");

    for (let i = 0; i < qtd; i++) {
      db.pecas.push({
        id: gerarIdInterno(),
        codigo,
        nome,
        custo,
        preco,
        loteId,
        dataCompra
      });
    }

    e.target.reset();
    document.getElementById("peca-qtd").value = 1;
    salvar();
  });

  /* Lote */
  document.getElementById("form-lote").addEventListener("submit", e => {
    e.preventDefault();
    if (bootEmAndamento && !bootConcluido) {
      abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de lançar dados novos.");
      return;
    }
    db.lotes.push({
      id: "L" + Date.now().toString(),
      desc: document.getElementById("lote-desc").value.trim(),
      data: document.getElementById("lote-data").value,
      frete: Number(document.getElementById("lote-frete").value) || 0,
      qtd: Number(document.getElementById("lote-qtd").value) || 1
    });
    e.target.reset();
    document.getElementById("lote-data").value = hojeISO();
    salvar();
  });

  /* Custo avulso */
  document.getElementById("form-custo").addEventListener("submit", e => {
    e.preventDefault();
    if (bootEmAndamento && !bootConcluido) {
      abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de lançar dados novos.");
      return;
    }
    db.custos.push({
      id: "C" + Date.now().toString(),
      data: document.getElementById("custo-data").value,
      tipo: document.getElementById("custo-tipo").value,
      desc: document.getElementById("custo-desc").value.trim(),
      valor: Number(document.getElementById("custo-valor").value) || 0
    });
    e.target.reset();
    document.getElementById("custo-data").value = hojeISO();
    salvar();
  });

  /* Configurações */
  document.getElementById("form-config").addEventListener("submit", e => {
    e.preventDefault();
    if (bootEmAndamento && !bootConcluido) {
      abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de salvar configurações.");
      return;
    }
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

  /* Modalidade -> taxa automática */
  document.getElementById("venda-modalidade").addEventListener("change", e => {
    document.getElementById("venda-taxa").value = db.config[e.target.value] ?? 0;
  });

  /* Venda */
  document.getElementById("form-venda").addEventListener("submit", e => {
    e.preventDefault();
    if (bootEmAndamento && !bootConcluido) {
      abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de lançar uma venda.");
      return;
    }
    const pecaId = document.getElementById("venda-peca").value;
    const peca = db.pecas.find(p => p.id === pecaId);
    if (!peca) return alert("Selecione uma peça do estoque.");
    if (pecaVendida(pecaId)) return alert("Essa unidade já foi vendida!");

    const valor = Number(document.getElementById("venda-valor").value) || 0;
    const taxa = Number(document.getElementById("venda-taxa").value) || 0;
    const embalagem = Number(document.getElementById("venda-embalagem").value) || 0;

    const custo = custoRealPeca(peca);
    const valorTaxa = valor * (taxa / 100);
    const lucroLiquido = valor - custo - valorTaxa - embalagem;
    const markup = calcularMarkup(valor, custo);
    const margemLiquida = calcularMargemLiquida(lucroLiquido, valor);

    db.vendas.push({
      id: "V" + Date.now().toString(),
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
      markup,
      margemLiquida,
      lucroLiquido
    });

    e.target.reset();
    document.getElementById("venda-data").value = hojeISO();
    document.getElementById("venda-embalagem").value = db.config.embalagemPadrao || 0;
    document.getElementById("venda-taxa").value =
      db.config[document.getElementById("venda-modalidade").value] ?? 0;
    salvar();
  });

  /* Filtro de mês no painel */
  const selMes = document.getElementById("filtro-mes");
  if (selMes) {
    selMes.addEventListener("change", e => {
      filtroMesAtual = e.target.value;
      renderTudo();
    });
  }
}

/* ====== 8. EXCLUIR ====== */
window.excluirItem = function (tipo, id) {
  if (bootEmAndamento && !bootConcluido) {
    abrirModalNuvem("Aguarde a verificação inicial da nuvem antes de excluir registros.");
    return;
  }
  if (!confirm("Tem certeza que deseja excluir este registro?")) return;
  if (tipo === "venda") db.vendas = db.vendas.filter(x => x.id !== id);
  if (tipo === "peca") db.pecas = db.pecas.filter(x => x.id !== id);
  if (tipo === "lote") db.lotes = db.lotes.filter(x => x.id !== id);
  if (tipo === "custo") db.custos = db.custos.filter(x => x.id !== id);
  salvar();
};

/* ====== 9. RENDERIZAÇÃO ====== */
function renderTudo() {
  /* Select de peças disponíveis */
  const selPeca = document.getElementById("venda-peca");
  if (selPeca) {
    selPeca.innerHTML = '<option value="">— escolha —</option>';
    db.pecas.forEach(p => {
      if (!pecaVendida(p.id)) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `#${p.id} | ${p.codigo} — ${p.nome} (${brl(p.preco)})`;
        selPeca.appendChild(opt);
      }
    });
  }

  const selLote = document.getElementById("peca-lote");
  if (selLote) {
    selLote.innerHTML = '<option value="">— sem lote —</option>';
    db.lotes.forEach(l => {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = `${l.desc} (${formatarDataBR(l.data)})`;
      selLote.appendChild(opt);
    });
  }

  /* Filtro de meses */
  const selMes = document.getElementById("filtro-mes");
  if (selMes) {
    const mesesDisponiveis = Array.from(
      new Set(db.vendas.map(v => anoMes(v.data)).filter(Boolean))
    ).sort().reverse();

    selMes.innerHTML = '<option value="todos">Todos os meses</option>';
    mesesDisponiveis.forEach(ym => {
      const opt = document.createElement("option");
      opt.value = ym;
      opt.textContent = nomeMesAno(ym);
      selMes.appendChild(opt);
    });
    selMes.value = filtroMesAtual;
    if (!mesesDisponiveis.includes(filtroMesAtual) && filtroMesAtual !== "todos") {
      filtroMesAtual = "todos";
      selMes.value = "todos";
    }
  }

  /* Config inputs */
  ["Pix", "Cartão", "Link", "Dinheiro"].forEach(m => {
    const el = document.getElementById("taxa-" + m);
    if (el) el.value = db.config[m] ?? 0;
  });
  const elEmb = document.getElementById("config-embalagem");
  if (elEmb) elEmb.value = db.config.embalagemPadrao ?? 0;

  const modAtual = document.getElementById("venda-modalidade")?.value || "Pix";
  const elTaxaVenda = document.getElementById("venda-taxa");
  if (elTaxaVenda) elTaxaVenda.value = db.config[modAtual] ?? 0;

  /* Tabela Peças */
  const tbPecas = document.querySelector("#tabela-pecas tbody");
  if (tbPecas) {
    tbPecas.innerHTML = "";
    db.pecas
      .slice()
      .sort((a, b) => String(b.id).localeCompare(String(a.id)))
      .forEach(p => {
        const tr = document.createElement("tr");
        const vendida = pecaVendida(p.id);
        const nomeLote = p.loteId
          ? (db.lotes.find(l => l.id === p.loteId)?.desc || "")
          : "";
        const custoReal = custoRealPeca(p);
        const markupSug = calcularMarkup(p.preco, custoReal);

        tr.innerHTML = `
          <td>#${p.id}</td>
          <td>${p.codigo}</td>
          <td>${p.nome}${nomeLote ? `<br><small style="color:#666">Lote: ${nomeLote} • Compra: ${formatarDataBR(p.dataCompra)}</small>` : ""}</td>
          <td>${brl(p.custo)}</td>
          <td>${brl(p.preco)}</td>
          <td>${brl(custoReal)}</td>
          <td class="${classeMargem(markupSug)}">${markupSug === null ? "—" : pct(markupSug)}</td>
          <td><span class="badge ${vendida ? "badge-ok" : "badge-pend"}">${vendida ? "Vendida" : "Em estoque"}</span></td>
          <td class="acoes"><button onclick="excluirItem('peca','${p.id}')">🗑️</button></td>
        `;
        tbPecas.appendChild(tr);
      });
  }

  /* Tabela Lotes */
  const tbLotes = document.querySelector("#tabela-lotes tbody");
  if (tbLotes) {
    tbLotes.innerHTML = "";
    db.lotes.forEach(l => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${formatarDataBR(l.data)}</td>
        <td>${l.desc}</td>
        <td>${brl(l.frete)}</td>
        <td>${l.qtd}</td>
        <td>${brl(l.frete / (l.qtd || 1))}</td>
        <td class="acoes"><button onclick="excluirItem('lote','${l.id}')">🗑️</button></td>
      `;
      tbLotes.appendChild(tr);
    });
  }

  /* Tabela Custos */
  const tbCustos = document.querySelector("#tabela-custos tbody");
  if (tbCustos) {
    tbCustos.innerHTML = "";
    db.custos.forEach(c => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${formatarDataBR(c.data)}</td>
        <td>${c.tipo}</td>
        <td>${c.desc}</td>
        <td>${brl(c.valor)}</td>
        <td class="acoes"><button onclick="excluirItem('custo','${c.id}')">🗑️</button></td>
      `;
      tbCustos.appendChild(tr);
    });
  }

  /* Tabela Vendas */
  const tbVendas = document.querySelector("#tabela-vendas tbody");
  if (tbVendas) {
    tbVendas.innerHTML = "";
    let totValor = 0, totLucro = 0;

    db.vendas
      .slice()
      .sort((a, b) => (b.data || "").localeCompare(a.data || ""))
      .forEach(v => {
        totValor += Number(v.valor) || 0;
        totLucro += Number(v.lucroLiquido) || 0;

        const custo = Number(v.custoPeca) || 0;
        const markup = (v.markup !== undefined && v.markup !== null && v.markup !== "")
          ? Number(v.markup)
          : calcularMarkup(v.valor, custo);
        const margem = (v.margemLiquida !== undefined && v.margemLiquida !== null && v.margemLiquida !== "")
          ? Number(v.margemLiquida)
          : calcularMargemLiquida(v.lucroLiquido, v.valor);

        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${formatarDataBR(v.data)}</td>
          <td>${v.pecaCodigo}</td>
          <td>${v.pecaNome}</td>
          <td>${v.cliente}</td>
          <td>${brl(v.valor)}</td>
          <td>${markup === null || isNaN(markup) ? "—" : pct(markup)}</td>
          <td class="${classeMargem(margem)}">${margem === null || isNaN(margem) ? "—" : pct(margem)}</td>
          <td>${v.modalidade}</td>
          <td>${pct(v.taxa)}</td>
          <td>${brl(v.embalagem)}</td>
          <td><strong>${brl(v.lucroLiquido)}</strong></td>
          <td class="acoes"><button onclick="excluirItem('venda','${v.id}')">🗑️</button></td>
        `;
        tbVendas.appendChild(tr);
      });

    const totVEl = document.getElementById("total-vendas-valor");
    const totLEl = document.getElementById("total-vendas-lucro");
    if (totVEl) totVEl.textContent = brl(totValor);
    if (totLEl) totLEl.textContent = brl(totLucro);
  }

  /* Filtro aplicado para KPIs e gráfico */
  const vendasFiltradas = filtroMesAtual === "todos"
    ? db.vendas
    : db.vendas.filter(v => anoMes(v.data) === filtroMesAtual);

  const custosFiltrados = filtroMesAtual === "todos"
    ? db.custos
    : db.custos.filter(c => anoMes(c.data) === filtroMesAtual);

  /* KPIs Painel */
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);

  const lucroHojeSeguro = db.vendas
    .filter(v => String(v.data || "").slice(0, 10) === hoje)
    .reduce((s, v) => s + (Number(v.lucroLiquido) || 0), 0);

  const lucroMes = db.vendas
    .filter(v => anoMes(v.data) === mesAtual)
    .reduce((s, v) => s + (Number(v.lucroLiquido) || 0), 0);

  const lucroTotal = vendasFiltradas.reduce((s, v) => s + (Number(v.lucroLiquido) || 0), 0);
  const faturamento = vendasFiltradas.reduce((s, v) => s + (Number(v.valor) || 0), 0);
  const custosAvulsos = custosFiltrados.reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const custosTotais =
    vendasFiltradas.reduce(
      (s, v) =>
        s +
        (Number(v.custoPeca) || 0) +
        (Number(v.embalagem) || 0) +
        ((Number(v.valor) || 0) * (Number(v.taxa) || 0) / 100),
      0
    ) + custosAvulsos;

  /* Markup médio ponderado pelo custo */
  let somaCustos = 0, somaMarkupPonderado = 0;
  vendasFiltradas.forEach(v => {
    const custo = Number(v.custoPeca) || 0;
    const mk = (v.markup !== undefined && v.markup !== null && v.markup !== "")
      ? Number(v.markup)
      : calcularMarkup(v.valor, custo);
    if (custo > 0 && mk !== null && !isNaN(mk)) {
      somaCustos += custo;
      somaMarkupPonderado += mk * custo;
    }
  });
  const markupMedio = somaCustos > 0 ? somaMarkupPonderado / somaCustos : null;

  const setKpi = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setKpi("kpi-hoje", brl(lucroHojeSeguro));
  setKpi("kpi-mes", brl(lucroMes));
  setKpi("kpi-total", brl(lucroTotal));
  setKpi("kpi-faturamento", brl(faturamento));
  setKpi("kpi-custos", brl(custosTotais));
  setKpi("kpi-margem", faturamento ? pct((lucroTotal / faturamento) * 100) : "0,00%");
  setKpi("kpi-markup-medio", markupMedio === null ? "—" : pct(markupMedio));

  /* Últimas 5 vendas */
  const tbUlt = document.querySelector("#tabela-ultimas-vendas tbody");
  if (tbUlt) {
    tbUlt.innerHTML = "";
    vendasFiltradas
      .slice()
      .sort((a, b) => (b.data || "").localeCompare(a.data || ""))
      .slice(0, 5)
      .forEach(v => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${formatarDataBR(v.data)}</td>
          <td>${v.pecaCodigo} — ${v.pecaNome}</td>
          <td>${v.cliente}</td>
          <td>${brl(v.valor)}</td>
          <td><strong>${brl(v.lucroLiquido)}</strong></td>
        `;
        tbUlt.appendChild(tr);
      });
  }

  /* Gráfico por mês */
  renderGraficoMeses();
}

/* ====== 9.1 GRÁFICO DE BARRAS POR MÊS ====== */
function renderGraficoMeses() {
  const container = document.getElementById("grafico-meses");
  if (!container) return;

  const porMes = {};
  db.vendas.forEach(v => {
    const ym = anoMes(v.data);
    if (!ym) return;
    porMes[ym] = (porMes[ym] || 0) + (Number(v.lucroLiquido) || 0);
  });

  const meses = Object.keys(porMes).sort();
  if (meses.length === 0) {
    container.innerHTML = `<p class="vazio">Sem vendas registradas ainda.</p>`;
    return;
  }

  const maxLucro = Math.max(...meses.map(m => porMes[m]), 0) || 1;

  container.innerHTML = meses.map(ym => {
    const lucro = porMes[ym];
    const altura = Math.max(6, Math.round((Math.max(lucro, 0) / maxLucro) * 100));
    const destaque = ym === filtroMesAtual ? "barra-destaque" : "";
    return `
      <div class="barra-mes">
        <span class="valor-mes">${brl(lucro)}</span>
        <div class="barra ${destaque}" style="height:${altura}px" title="${nomeMesAno(ym)}: ${brl(lucro)}"></div>
        <span class="label-mes">${nomeMesAno(ym)}</span>
      </div>
    `;
  }).join("");
}

/* ====== 10. BACKUP LOCAL (JSON / CSV) ====== */
function initBackupLocal() {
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
        db.config = {
          Pix: 0, "Cartão": 3, Link: 3.5, Dinheiro: 0, embalagemPadrao: 0,
          ...(db.config || {})
        };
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
      ["Data", "Codigo", "Peca", "Cliente", "Valor", "Markup%", "MargemLiquida%", "Modalidade", "Taxa%", "Embalagem", "CustoPeca", "LucroLiquido"],
      ...db.vendas.map(v => {
        const custo = Number(v.custoPeca) || 0;
        const mk = (v.markup !== undefined && v.markup !== null && v.markup !== "")
          ? Number(v.markup)
          : calcularMarkup(v.valor, custo);
        const mg = (v.margemLiquida !== undefined && v.margemLiquida !== null && v.margemLiquida !== "")
          ? Number(v.margemLiquida)
          : calcularMargemLiquida(v.lucroLiquido, v.valor);
        return [
          formatarDataBR(v.data),
          v.pecaCodigo,
          v.pecaNome,
          v.cliente,
          (Number(v.valor) || 0).toFixed(2).replace(".", ","),
          mk === null ? "" : mk.toFixed(2).replace(".", ","),
          mg === null ? "" : mg.toFixed(2).replace(".", ","),
          v.modalidade,
          String(v.taxa).replace(".", ","),
          (Number(v.embalagem) || 0).toFixed(2).replace(".", ","),
          custo.toFixed(2).replace(".", ","),
          (Number(v.lucroLiquido) || 0).toFixed(2).replace(".", ",")
        ];
      })
    ];
    const csv = linhas.map(l => l.join(";")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fluture-vendas-${hojeISO()}.csv`;
    a.click();
  });
}

/* ====== 11. SINCRONIZAÇÃO COM GOOGLE SHEETS ====== */
function nuvemConfigurada() {
  return GAS_URL && !GAS_URL.includes("COLE_AQUI");
}

function configParaLinhas(cfg) {
  return Object.keys(cfg).map(k => ({ chave: k, valor: cfg[k] }));
}

function linhasParaConfig(rows) {
  const cfg = {};
  (rows || []).forEach(r => {
    if (r && r.chave !== undefined) cfg[r.chave] = Number(r.valor) || 0;
  });
  return cfg;
}

async function syncNuvemEnviar(silencioso = false) {
  if (!nuvemConfigurada()) {
    setStatusNuvem("warn", "Nuvem: não configurada");
    if (!silencioso) alert("Configure a URL do Apps Script no app.js (const GAS_URL).");
    return false;
  }

  try {
    setStatusNuvem("sync", "Nuvem: enviando...");

    const payload = {
      action: "sync",
      data: {
        pecas: db.pecas,
        vendas: db.vendas,
        lotes: db.lotes,
        custos: db.custos,
        config: configParaLinhas(db.config)
      }
    };

    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload)
    });

    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "Erro desconhecido");

    setStatusNuvem("ok", "Nuvem: sincronizado");
    esconderBannerNuvem();
    if (!silencioso) alert("Dados enviados para a nuvem com sucesso!");
    return true;
  } catch (err) {
    console.warn("Erro ao enviar para a nuvem:", err);
    setStatusNuvem("off", "Nuvem: sem conexão");
    mostrarBannerNuvem("⚠️ Não foi possível enviar para a nuvem. Verifique a conexão ou clique em Baixar da nuvem.");
    if (!silencioso) alert("Falha ao enviar para a nuvem: " + err.message);
    return false;
  }
}

async function syncNuvemBaixar(silencioso = false) {
  if (!nuvemConfigurada()) {
    setStatusNuvem("warn", "Nuvem: não configurada");
    if (!silencioso) alert("Configure a URL do Apps Script no app.js (const GAS_URL).");
    return false;
  }

  try {
    setStatusNuvem("sync", "Nuvem: baixando...");

    const res = await fetch(GAS_URL + "?t=" + Date.now());
    const json = await res.json();
    if (!json.ok || !json.data) throw new Error(json.error || "Resposta inválida");

    const cloud = json.data;
    db.pecas = cloud.pecas || [];
    db.vendas = cloud.vendas || [];
    db.lotes = cloud.lotes || [];
    db.custos = cloud.custos || [];
    db.config = {
      Pix: 0, "Cartão": 3, Link: 3.5, Dinheiro: 0, embalagemPadrao: 0,
      ...linhasParaConfig(cloud.config)
    };

    salvarLocal();
    setStatusNuvem("ok", "Nuvem: dados atualizados");
    esconderBannerNuvem();
    if (!silencioso) alert("Dados baixados da nuvem com sucesso!");
    return true;
  } catch (err) {
    console.warn("Erro ao baixar da nuvem:", err);
    setStatusNuvem("off", "Nuvem: sem conexão");
    mostrarBannerNuvem("⚠️ Não foi possível baixar os dados da nuvem agora. Você está usando dados locais.");
    if (!silencioso) alert("Falha ao baixar da nuvem: " + err.message);
    return false;
  }
}

function agendarSyncNuvem() {
  if (!nuvemConfigurada()) {
    setStatusNuvem("warn", "Nuvem: não configurada");
    return;
  }
  clearTimeout(syncTimer);
  setStatusNuvem("sync", "Nuvem: aguardando...");
  syncTimer = setTimeout(() => {
    syncNuvemEnviar(true);
  }, SYNC_DEBOUNCE_MS);
}

function initBotoesNuvem() {
  const btnPush = document.getElementById("btn-sync-push");
  const btnPull = document.getElementById("btn-sync-pull");
  if (btnPush) btnPush.addEventListener("click", () => syncNuvemEnviar(false));
  if (btnPull) btnPull.addEventListener("click", () => syncNuvemBaixar(false));

  // Botões do banner
  const bannerBaixar = document.getElementById("banner-btn-baixar");
  const bannerFechar = document.getElementById("banner-btn-fechar");
  if (bannerBaixar) bannerBaixar.addEventListener("click", () => syncNuvemBaixar(false));
  if (bannerFechar) bannerFechar.addEventListener("click", () => esconderBannerNuvem());

  // Botões do modal
  const modalBaixar = document.getElementById("modal-btn-baixar");
  const modalContinuar = document.getElementById("modal-btn-continuar");
  if (modalBaixar) {
    modalBaixar.addEventListener("click", async () => {
      fecharModalNuvem();
      const ok = await syncNuvemBaixar(true);
      if (ok) {
        bootConcluido = true;
        bootSucesso = true;
        bootEmAndamento = false;
      } else {
        mostrarBannerNuvem("⚠️ Ainda não foi possível baixar da nuvem. Você pode continuar, mas os dados podem estar desatualizados.");
      }
    });
  }
  if (modalContinuar) {
    modalContinuar.addEventListener("click", () => {
      modalFoiIgnoradoNestaSessao = true;
      bootConcluido = true;
      bootEmAndamento = false;
      fecharModalNuvem();
      mostrarBannerNuvem("⚠️ Você optou por continuar com dados locais. Se for lançar, clique em Baixar da nuvem antes.");
    });
  }
}

/* ====== 12. INICIALIZAÇÃO ====== */
function initDatasPadrao() {
  const dVenda = document.getElementById("venda-data");
  const dLote = document.getElementById("lote-data");
  const dCusto = document.getElementById("custo-data");
  if (dVenda) dVenda.value = hojeISO();
  if (dLote) dLote.value = hojeISO();
  if (dCusto) dCusto.value = hojeISO();

  const emb = document.getElementById("venda-embalagem");
  if (emb) emb.value = db.config.embalagemPadrao || 0;
}

document.addEventListener("DOMContentLoaded", async () => {
  carregarLocal();
  initTabs();
  initForms();
  initBackupLocal();
  initBotoesNuvem();
  initDatasPadrao();
  renderTudo();

  if (!nuvemConfigurada()) {
    setStatusNuvem("warn", "Nuvem: não configurada");
    return;
  }

  bootEmAndamento = true;
  bootConcluido = false;
  bootSucesso = false;

  setStatusNuvem("sync", "Nuvem: conectando...");

  // Timer: se demorar mais que 3s, abre o modal de aviso
  const timerBoot = setTimeout(() => {
    if (!bootConcluido) {
      abrirModalNuvem("A nuvem está demorando para responder. Para garantir que você está com os dados mais recentes, recomendamos aguardar ou baixar agora.");
    }
  }, TEMPO_LIMITE_BOOT_MS);

  const ok = await syncNuvemBaixar(true);
  clearTimeout(timerBoot);

  if (ok) {
    bootSucesso = true;
    bootConcluido = true;
    bootEmAndamento = false;
    fecharModalNuvem();
    esconderBannerNuvem();
  } else {
    bootSucesso = false;
    bootConcluido = true;
    bootEmAndamento = false;
    abrirModalNuvem("Não foi possível baixar os dados mais recentes da nuvem. Para evitar lançamentos em cima de dados desatualizados, recomendamos clicar em Baixar agora. Você também pode continuar com os dados locais.");
    mostrarBannerNuvem("⚠️ Não foi possível atualizar da nuvem. Use Baixar da nuvem antes de lançar novos dados.");
  }
});
