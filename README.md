# 💎 Fluture Semijoias — Controle de Vendas & Lucro

Aplicativo web (PWA) para controle financeiro e de estoque de semijoias, feito para a **Fluture Semijoias** — *"Beleza que se transforma."*

Desenvolvido para rodar diretamente no navegador (celular ou computador), com **sincronização em nuvem via Google Sheets** e **backup local em JSON/CSV**.

---

## 🚀 Acesso

- **Aplicativo:** [https://th-thgoncalves.github.io/fluture-controle/](https://th-thgoncalves.github.io/fluture-controle/)
- **Repositório:** GitHub Pages

---

## ✨ Funcionalidades

### 📊 Painel
- **Lucro hoje**, **lucro no mês**, **lucro total**
- **Faturamento total**
- **Custos totais** (peças + taxas + embalagens + custos avulsos)
- **Margem líquida** (%)
- **Markup médio** ponderado pelo custo
- **Filtro por mês**
- **Gráfico de barras** de lucro líquido por mês
- **Últimas 5 vendas**

### 🛒 Vendas
- Cadastro de venda vinculada a uma unidade específica do estoque
- **Taxa automática por modalidade** (Pix, Cartão, Link, Dinheiro)
- Campo de **embalagem** (R$)
- Cálculo automático de:
  - **Lucro líquido** (valor − custo real − taxa − embalagem)
  - **% Markup** (sobre o custo real)
  - **% Margem líquida** (sobre o valor vendido)
- Cores de alerta na margem (verde/amarelo/vermelho)

### 📦 Peças / Estoque
- Cadastro de peças com **SKU repetível** (o mesmo código pode ser comprado várias vezes)
- **ID interno automático** por unidade (`#0001`, `#0002`...)
- Campo de **quantidade** para lançar várias unidades iguais de uma vez
- **Custo unitário variável** (permite registrar descontos ou aumentos do fornecedor)
- Rateio automático de frete/Uber por lote
- Coluna **% Markup sugerido** para conferir precificação antes de vender
- Status **Em estoque / Vendida**

### 🚕 Lotes / Uber
- Cadastro de lotes de compra com **frete total** e **quantidade de peças**
- Cálculo automático do **frete por peça**
- O valor do frete é somado ao custo real de cada peça vinculada ao lote

### 💸 Custos Avulsos
- Lançamento de custos como **Folheto**, **Caixinha**, **Uber** ou **Outro**
- Entram no cálculo de custos totais do Painel

### ⚙️ Configurações
- Taxas percentuais por modalidade: **Pix**, **Cartão**, **Link**, **Dinheiro**
- Valor padrão de **embalagem**

### ☁️ Sincronização e Backup
- **Google Sheets** como banco de dados na nuvem (via Google Apps Script)
- Botões manuais: **Enviar para a nuvem** e **Baixar da nuvem**
- Sincronização automática após cada alteração (com debounce)
- **Exportar backup JSON** (restaurável)
- **Importar backup JSON**
- **Exportar vendas em CSV** (abre no Excel/Sheets)

### 📅 Datas
- Exibição no padrão brasileiro (`dd/mm/aaaa`), mesmo quando a planilha retorna ISO (`YYYY-MM-DDTHH:MM:SSZ`)

---

## 🧱 Arquitetura

```
fluture-controle/
├── index.html      # Estrutura da interface (abas, formulários, tabelas)
├── styles.css      # Visual Fluture Semijoias (vinho + dourado)
├── app.js          # Lógica, cálculos, localStorage, sync com Google Sheets
├── manifest.json   # (opcional) Configuração PWA
├── sw.js           # (opcional) Service Worker para modo offline
└── README.md       # Este arquivo
```

### Tecnologias
- **HTML5 / CSS3 / JavaScript puro** (sem frameworks)
- **localStorage** para cache local
- **Google Sheets + Google Apps Script** como backend na nuvem
- **GitHub Pages** para hospedagem gratuita

---

## ☁️ Configuração do Google Sheets (Backend)

O app usa um **Google Apps Script** vinculado a uma planilha como API.

### 1. Planilha
Crie uma planilha com as abas:
- `pecas` — colunas: `id`, `codigo`, `nome`, `custo`, `preco`, `loteId`, `dataCompra`
- `vendas` — colunas: `id`, `data`, `pecaId`, `pecaCodigo`, `pecaNome`, `cliente`, `valor`, `modalidade`, `taxa`, `embalagem`, `custoPeca`, `lucroLiquido`, `markup`, `margemLiquida`
- `lotes` — colunas: `id`, `desc`, `data`, `frete`, `qtd`
- `custos` — colunas: `id`, `data`, `tipo`, `desc`, `valor`
- `config` — colunas: `chave`, `valor`

> O script também cria/ajusta automaticamente as abas e cabeçalhos, se necessário.

### 2. Apps Script
1. Na planilha, abra **Extensões → Apps Script**.
2. Cole o código do backend (`doGet` / `doPost`).
3. Salve e implante como **Aplicativo da Web**:
   - Executar como: **seu e-mail**
   - Quem pode acessar: **Qualquer pessoa**
4. Copie a URL gerada (termina em `/exec`).
5. No `app.js`, atualize a constante:

```js
const GAS_URL = "https://script.google.com/macros/s/SEU_ID/exec";
```

> Sempre que alterar o código do Apps Script, faça **Implantar → Gerenciar implantações → Nova versão**.

---

## 📱 Como usar no celular (PWA)

1. Abra o link do app no navegador do celular (Chrome no Android, Safari no iPhone).
2. Menu do navegador → **Adicionar à tela inicial**.
3. O app abre em tela cheia, com ícone próprio, e funciona offline com os dados em cache.

> Para o modo offline completo (Service Worker), inclua `manifest.json` e `sw.js` no repositório.

---

## 🔄 Fluxo de sincronização

- **Ao abrir o app:** tenta baixar os dados da nuvem automaticamente.
- **Ao salvar qualquer alteração:** agenda um envio para a nuvem (~1,2s depois).
- **Botões manuais:**
  - ☁️ **Enviar para a nuvem** — sobrescreve a planilha com os dados atuais.
  - ☁️ **Baixar da nuvem** — substitui os dados locais pelos da planilha.

> ⚠️ **Uso simultâneo:** o modo atual é "sobrescrever tudo". Se duas pessoas lançarem vendas ao mesmo tempo em celulares diferentes sem baixar antes, a última sincronização pode sobrescrever a outra. Recomenda-se clicar em **Baixar da nuvem** antes de lançar quando estiver em outro aparelho.

---

## 💾 Backup e segurança

- Os dados ficam salvos no **localStorage** do navegador e na **planilha do Google Sheets**.
- Recomenda-se exportar o **backup JSON** periodicamente (ex.: 1x por semana ou após lotes grandes).
- Para restaurar, use **Importar backup** no Painel.

---

## 🧮 Regras de cálculo

### Custo real da peça
```
custo real = custo da peça + (frete do lote ÷ qtd. de peças do lote)
```

### Lucro líquido da venda
```
lucro líquido = valor vendido − custo real − (valor × taxa%) − embalagem
```

### % Markup (sobre o custo)
```
markup% = ((valor vendido − custo real) ÷ custo real) × 100
```

### % Margem líquida (sobre a venda)
```
margem líquida% = (lucro líquido ÷ valor vendido) × 100
```

### Markup médio (Painel)
Ponderado pelo custo real de cada venda — reflete o markup médio real do período filtrado.

---

## 🎨 Identidade visual

Baseada na marca **Fluture Semijoias**:

| Elemento | Cor |
|---|---|
| Vinho escuro | `#32080F` |
| Vinho principal | `#4A0E17` |
| Vinho cartão | `#5E111D` |
| Dourado | `#C99E4A` |
| Dourado claro | `#F2D28B` |
| Creme (tabelas/formulários) | `#FBF6EE` |

---

## 🛠️ Desenvolvimento

O projeto não usa build tools nem dependências externas — é só editar os arquivos e subir para o GitHub Pages.

### Testar localmente
- Abra `index.html` no navegador (funciona para uso básico), **ou**
- Use **Live Server** (VS Code) / `python -m http.server` para testar com Service Worker e PWA.

---

## ✅ Roadmap / Melhorias futuras

- [ ] Merge inteligente na nuvem (evitar sobrescrita em uso simultâneo)
- [ ] Ícone personalizado da Fluture (borboleta dourada) no manifest/PWA
- [ ] Filtro por ano além do mês
- [ ] Relatório imprimível / PDF
- [ ] Alerta de estoque parado (peças em estoque há X dias)
- [ ] Gráfico de vendas por modalidade de pagamento
- [ ] Login simples para separar dados de sócios/usuários

---

## 📄 Licença

Projeto pessoal de uso interno da **Fluture Semijoias**.
