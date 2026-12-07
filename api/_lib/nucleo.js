/* ==========================================================
   api/_lib/nucleo.js
   FALTANTE ADUANA — lógica do servidor (lê e grava a planilha do Google Sheets).
   É o antigo Painel.gs (Apps Script) passado para Node: janela a partir do sorting (48 h desde 17/11/2026; antes 36 h),
   mesma leitura só dos dias D..D+2, mesmas regras, resumo diário, responsáveis e Volumoso × Sorting.

   criarNucleo({ planilha, cache, regras, usuario })
     planilha: adaptador assíncrono (ver sheets.js): existe, ler, atualizar, anexar, limpar, criarAba, url
     cache:    { ler(chave), gravar(chave, valor, segundos) } — tabela faltantes_cache no Supabase
     regras:   texto de js/faltantes-regras.js (o MESMO arquivo que a tela usa)
     usuario:  e-mail de quem está logado (vai em "Quem classificou" / "Quem preencheu")
     fotos:    { listar, ler(dia), gravar(dia, valor, n, origem) } — tabela faltantes_foto (sql/020), FOTO DO DIA
     extras:   (só para recuperar dias arquivados) { fonte: [planilha, ...] } — outras planilhas lidas JUNTO com a Base SSP53

   FOTO DO DIA (25/11/2026): a planilha guarda só 15 dias. Quando um dia termina (janela de 48 h de todos os pacotes
   fechada), o dia calculado é guardado no Supabase para sempre. A lista de dias junta a aba Aduana com as fotos; um dia
   que já saiu da aba Aduana é aberto pela foto (as classificações manuais continuam vindo da planilha).
   ========================================================== */

const CFG = {
  JANELA_HORAS: 48,   // linha do tempo: 1º bipe do pacote no Histórico (sorting) no dia + 48 h (era 36 h até 17/11/2026)
  DIAS_LEITURA: 3,    // lê o dia analisado e os 2 seguintes
  CACHE_SEG: 6 * 3600,      // dia antigo: guardado 6 h
  CACHE_RECENTE_SEG: 600,   // dia dos últimos 4 dias (ainda recebe bipes): 10 min
  DIAS_RECENTES: 4,
  DIAS_CACHE_SEG: 300,      // lista de dias: 5 min
  PREPARAR_DIAS: 3,         // quando a planilha avisa que recebeu dados, recalcula os 3 dias mais recentes
  INICIO_NOVA: '01/12/2026', // planilha nova: base começa do zero aqui (novembro não entra)
  ABA_RESUMO_NOVA: 'Resumo diário (planilha nova)', // resumo do período da base nova (o antigo fica como está)
  GAIOLAS_SEG: 180 * 86400, // conta da gaiola guardada 180 dias (a planilha nova apaga o carrinho depois de 48 h)
  PREPARAR_TEMPO_MS: 40000, // ... sem passar de 40 s (o Vercel corta em 60)
  FOTOS_POR_AVISO: 2,       // a cada aviso da planilha, tira a foto de até 2 dias encerrados que ainda não têm foto
  JUNTAR_BLOCOS: 1500,      // blocos de linhas do mesmo dia com menos de 1500 linhas entre eles são lidos juntos (menos pedidos ao Google)
  ABA_MANUAL: 'Classificação manual',
  ABA_REGRAS: 'Regras',
  ABA_RESUMO: 'Resumo diário',
  ABA_RESPONSAVEIS: 'Responsáveis',
  ABA_ONE_BIPE: 'One Bipe',
  ABA_COLABORADORES: 'Colaboradores',
  ABA_LOG: 'Log importação',
};

/* Cada aba que entra na linha do tempo. "data" é a coluna usada para achar as linhas dos dias. */
const FONTES = {
  historico: { aba: 'Histórico', id: 'IdPacote', data: 'Data', hora: 'Horas',
    colunas: ['Data', 'Horas', 'IdPacote', 'SubStatus', 'UserID', 'Processo', 'Ext', 'Origem'],
    texto: (g) => juntar(g('Processo'), g('SubStatus'), g('Ext') || g('UserID'), g('Origem') && 'origem ' + g('Origem')) },
  carrinho: { aba: 'Auditoria de Carrinho', id: 'Shipment ID', data: 'Data', hora: 'Hora',
    colunas: ['Shipment ID', 'Data', 'Hora', 'Gaiola', 'Estado', 'Rep auditoria', 'Tipo'],
    texto: (g) => juntar(g('Gaiola') && 'gaiola ' + g('Gaiola'), g('Estado'), g('Rep auditoria')) },
  aduana: { aba: 'Aduana', id: 'Shipment ID', data: 'Data auditoria', hora: 'Hora',
    colunas: ['Shipment ID', 'Placa', 'Data auditoria', 'Hora', 'ID da rota', 'Estado', 'Rep auditoria', 'Tipo do pacote'],
    texto: (g) => juntar(g('ID da rota'), g('Estado'), g('Rep auditoria'), g('Placa') && 'placa ' + g('Placa')) },
  ps: { aba: 'Problem Solving', id: 'ID do pacote', data: 'Data', hora: 'Hora',
    colunas: ['ID do pacote', 'Problema', 'Estado', 'Problem Solver', 'Hora', 'Data', 'Resolução', 'Status de resolução',
      'Origem de dano', 'Motivo', 'Tipo de dano', 'Tipo de caso', 'Rota sugerida', 'Motivo da exclusão', 'ID do caso'],
    texto: (g) => juntar(g('Problema'), g('Estado'), g('Resolução'), g('Status de resolução'), g('Motivo'),
      g('Rota sugerida') && 'rota sugerida ' + g('Rota sugerida'), g('Problem Solver')) },
  // Desde 17/11/2026: aba "Base Inventário" (CSV importado pelo Apps Script da Base SSP53), não mais o espelho "Inventário"
  inventario: { aba: 'Base Inventário', id: 'Pacote', data: 'Data', hora: 'Hora',
    colunas: ['Pacote', 'Situação', 'Área', 'Operador', 'Comentário', 'Data', 'Hora'],
    texto: (g) => juntar(g('Situação'), g('Área'), g('Operador'), g('Comentário')) },
  torre: { aba: 'Torre Aduana', id: 'Shipment ID', data: 'Concluido em', hora: null,
    colunas: ['Shipment ID', 'Estado aduana', 'Rota', 'Gaiola (rota otim,)', 'Doca', 'Estado carrinho', 'Hora aduana', 'Auditor aduana',
      'Classificacao', 'Situacao', 'Status tratativa', 'Tratativa - responsavel/obs', 'Concluido em'],
    texto: (g) => juntar(g('Estado aduana'), g('Gaiola (rota otim,)'), g('Classificacao'), g('Status tratativa'), g('Tratativa - responsavel/obs')) },
  // (a Torre e o Direcionamento continuam na Base SSP53)
  direcionamento: { aba: 'Direcionamento Manual', id: 'ID DO PRODUTO', data: null, hora: null, quando: 'Carimbo de data/hora',
    colunas: ['Carimbo de data/hora', 'ID DO PRODUTO', 'STATUS', 'REDIRECIONAMENTO', 'ROTA', 'CICLO'],
    texto: (g) => juntar(g('STATUS'), g('REDIRECIONAMENTO') && 'redirecionamento ' + g('REDIRECIONAMENTO'), g('ROTA')) },
};

/* PLANILHA DE DADOS NOVA (07/12/2026): "Projeto_Faltante_Aduana" — abas pequenas, alimentadas pelo BigQuery e limpas
   sozinhas (depois de 48 h ficam só os pacotes faltantes). O painel lê daqui Aduana, Histórico (Conteinerização),
   Carrinho e Problem Solving; o resto (Base Inventário, Direcionamento, Regras, Classificação manual, Responsáveis,
   Resumo diário, Colaboradores) continua na Base SSP53. Os nomes das colunas são traduzidos para os nomes antigos
   (origem: nome antigo -> nome na planilha nova), então as regras não mudam. Rota = Gaiola + "_" + Ciclo (ex.: J11_PM1). */
const rotaDe = (g, c) => { g = String(g || '').trim(); c = String(c || '').trim(); return g && c && !g.includes('_') ? g + '_' + c : g; };
const FONTES_NOVA = {
  aduana: Object.assign({}, FONTES.aduana, { aba: 'Aduana/Auditoria',
    origem: { 'Shipment ID': 'Shipment_ID', 'Data auditoria': 'Data', 'Rep auditoria': 'Rep_auditoria', 'Tipo do pacote': 'Tipo_pacote' },
    extras: ['Gaiola', 'Ciclo'], derivar: (o) => { o['ID da rota'] = rotaDe(o['Gaiola'], o['Ciclo']); } }),
  historico: Object.assign({}, FONTES.historico, { aba: 'Conteinerização' }),
  carrinho: Object.assign({}, FONTES.carrinho, {
    origem: { 'Shipment ID': 'Shipment_ID', 'Rep auditoria': 'Rep_auditoria', 'Tipo': 'Tipo_pacote' },
    extras: ['Ciclo'], derivar: (o) => { o['Gaiola'] = rotaDe(o['Gaiola'], o['Ciclo']); } }),
  ps: Object.assign({}, FONTES.ps, { aba: 'Solução de Problema',
    origem: { 'ID do pacote': 'ID_do_pacote', 'Problem Solver': 'Problem_Solver', 'Hora': 'Hora_criacao', 'Data': 'Data_criacao',
      'Resolução': 'Resolucao', 'Status de resolução': 'Status_de_resolucao', 'Origem de dano': 'Origem_de_dano', 'Tipo de dano': 'Tipo_de_dano',
      'Tipo de caso': 'Tipo_de_caso', 'Rota sugerida': 'Rota_sugerida', 'Motivo da exclusão': 'Motivo_da_exclusao', 'ID do caso': 'ID_caso' } }),
};

const CAB_REGRAS = ['Ordem', 'Código', 'Ligada', 'Pergunta (se SIM, o pacote para aqui)', 'Resultado', 'Observação', 'Abas usadas'];
const CAB_MANUAL = ['Data', 'Shipment ID', 'Classificação', 'Raciocínio', 'Quem classificou', 'Regra conferida'];
const CAB_RESUMO = ['Dia', 'Shipment ID', 'Rota', 'Ilha', 'Rep aduana', 'Resultado da regra', 'Código da regra', 'Teve sorting', 'Atualizado em'];
const CAB_RESP = ['Data', 'Ilha', 'Responsável', 'Quem preencheu', 'Atualizado em'];
const REGRAS_INICIAIS = [
  ['1', 'R01', 'Sim', 'Bipado no Histórico e encontrado na Torre A MAIS em outra rota?', 'Erro de Conteinerização', '', 'Histórico, Torre Aduana, Aduana'],
  ['2', 'R02', 'Sim', 'Bipado no Histórico e bipado no Direcionamento Manual (qualquer resultado na auditoria de carrinho, torre ou aduana)?', '(coluna STATUS do Direcionamento Manual)', 'O resultado mostrado é o STATUS do Direcionamento', 'Histórico, Direcionamento Manual'],
  ['3', 'R03', 'Sim', 'Bipado no Histórico, faltante na Aduana e na Torre, e logo depois Verificado no Inventário?', 'Erro de Conteinerização', '', 'Histórico, Aduana, Torre Aduana, Inventário'],
  ['4', 'R04', 'Sim', 'Bipado no Histórico, faltante na Aduana e na Torre, e depois Problem Solving: pacote avariado / não reparado?', 'Pacote Avariado', 'Com ou sem auditoria de carrinho', 'Histórico, Aduana, Torre Aduana, Problem Solving'],
  ['5', 'R05', 'Sim', 'Bipado no Histórico, Pendente/Faltante ou não bipado na auditoria de carrinho, Faltante na Aduana na rota de origem e A MAIS na Aduana em outra rota?', 'Erro de Conteinerização', '', 'Histórico, Auditoria de Carrinho, Aduana'],
  ['6', 'R06', 'Sim', 'Bipado no Histórico, Pendente/Faltante ou não bipado na auditoria de carrinho, Faltante na Aduana e logo em seguida Verificado no Inventário (com ou sem Faltante na Torre)?', 'Erro de Conteinerização', '', 'Histórico, Auditoria de Carrinho, Aduana, Torre Aduana, Inventário'],
];

/* ---------- ajudantes ---------- */
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
function juntar(...p) { return p.filter((x) => x && String(x).trim() && String(x).trim() !== '-').join(' · '); }
const pad = (n) => String(n).padStart(2, '0');
const dmy = (d) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
const somaDias = (d, n) => { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };
const letra = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }; // 0 → A

/** "05/11/2026" (+ "7:33:31") → Date (horário de Brasília: o servidor roda com TZ=America/Sao_Paulo). */
function lerDataHora(data, hora) {
  const m = String(data || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  let h = m[4], mi = m[5], s = m[6];
  const t = String(hora || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (t) { h = t[1]; mi = t[2]; s = t[3]; }
  const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return new Date(ano, Number(m[2]) - 1, Number(m[1]), Number(h || 0), Number(mi || 0), Number(s || 0));
}
function diaDe(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return '';
  return pad(m[1]) + '/' + pad(m[2]) + '/' + (m[3].length === 2 ? '20' + m[3] : m[3]);
}
function ilhaDe(rota) { const m = String(rota || '').trim().toUpperCase().match(/^([A-Z]+)\d/); return m ? m[1] : ''; }
const agoraTxt = () => dmy(new Date()) + ' ' + new Date().toTimeString().slice(0, 8);
const cel = (v) => (v == null ? '' : String(v));

/** Dentro de UMA chamada ao servidor, guarda o cabeçalho (1:1) e as colunas inteiras (ex.: C2:C) já lidas, para não
    pedir de novo ao Google (o limite é 60 leituras por minuto). Qualquer gravação na aba apaga o que estava guardado dela. */
function comMemoria(planilha) {
  const guardado = new Map();
  const reutilizavel = (a1) => /^\d+:\d+$/.test(a1) || /^([A-Z]+)2:\1$/.test(a1);
  const esquecer = (aba) => { for (const k of [...guardado.keys()]) if (k.startsWith(aba + '\u0000')) guardado.delete(k); };
  return Object.assign(Object.create(planilha), {
    ler(aba, a1) {
      if (!reutilizavel(a1)) return planilha.ler(aba, a1);
      const k = aba + '\u0000' + a1;
      if (!guardado.has(k)) guardado.set(k, planilha.ler(aba, a1).catch((e) => { guardado.delete(k); throw e; }));
      return guardado.get(k);
    },
    async atualizar(aba, ...r) { esquecer(aba); return planilha.atualizar(aba, ...r); },
    async anexar(aba, ...r) { esquecer(aba); return planilha.anexar(aba, ...r); },
    async limpar(aba, ...r) { esquecer(aba); return planilha.limpar(aba, ...r); },
    async criarAba(aba, ...r) { esquecer(aba); return planilha.criarAba(aba, ...r); },
  });
}

function criarNucleo({ planilha, cache, regras: codigoRegras, usuario, fotos, extras, dadosPlanilha, modoAntigo }) {
  const P = comMemoria(planilha);
  const DADOS = dadosPlanilha ? comMemoria(dadosPlanilha) : null;
  // planilha nova ligada? (na recuperação de dias arquivados lê tudo do jeito antigo: Base SSP53 + arquivos)
  const NOVA = !!DADOS && !modoAntigo && !Object.keys(extras || {}).length;
  const ABA_RESUMO = NOVA ? CFG.ABA_RESUMO_NOVA : CFG.ABA_RESUMO;
  const INICIO = NOVA ? lerDataHora(CFG.INICIO_NOVA).getTime() : 0; // dias antes disso não aparecem na base nova
  const EXTRAS = {}; // fonte -> [planilha] lidas junto (recuperação dos arquivos)
  Object.keys(extras || {}).forEach((k) => { EXTRAS[k] = (extras[k] || []).filter(Boolean).map(comMemoria); });
  const quem = usuario || '(painel)';
  const memo = {}; // dentro de uma mesma chamada, não lê a mesma coisa duas vezes

  /* ---------- leitura ---------- */
  async function cabecalho(aba) {
    return ((await P.ler(aba, '1:1'))[0] || []).map((c) => cel(c).trim());
  }
  /** Linhas a partir da 2ª, nCols colunas (A..), com células vazias preenchidas com ''. */
  async function lerTudo(aba, nCols) {
    const v = await P.ler(aba, 'A2:' + letra(nCols - 1));
    return v.map((r) => Array.from({ length: nCols }, (_, j) => cel(r[j])));
  }

  /** Lê a aba na Base SSP53 e, se houver (recuperação), também nas planilhas de arquivo; junta as linhas. */
  async function lerAba(fonte, dias) {
    const r = NOVA && FONTES_NOVA[fonte] ? await lerAbaEm(DADOS, FONTES_NOVA[fonte], dias) : await lerAbaEm(P, FONTES[fonte], dias);
    for (const X of EXTRAS[fonte] || []) {
      const x = await lerAbaEm(X, FONTES[fonte], dias);
      if (!x.aviso) r.linhas = r.linhas.concat(x.linhas);
      else if (!r.linhas.length && r.aviso) r.aviso = x.aviso;
      if (r.aviso && x.linhas.length) delete r.aviso;
    }
    return r;
  }
  /** Lê uma aba devolvendo só as colunas pedidas (pelo nome do cabeçalho) e, se der, só as linhas dos dias pedidos. */
  async function lerAbaEm(P, f, dias) {
    if (!(await P.existe(f.aba))) return { linhas: [], aviso: 'Aba "' + f.aba + '" não existe.' };
    const cab = ((await P.ler(f.aba, '1:1'))[0] || []).map((c) => cel(c).trim());
    const idx = {};
    cab.forEach((c, i) => { const k = norm(c); if (c && !(k in idx)) idx[k] = i; });
    const src = (c) => norm((f.origem && f.origem[c]) || c); // nome antigo -> coluna na planilha (planilha nova)
    if (!(src(f.id) in idx)) return { linhas: [], aviso: 'Aba "' + f.aba + '": não achei a coluna "' + ((f.origem && f.origem[f.id]) || f.id) + '".' };
    const usar = [...f.colunas, ...(f.extras || [])].filter((c) => src(c) in idx);
    const menor = Math.min(...usar.map((c) => idx[src(c)])), maior = Math.max(...usar.map((c) => idx[src(c)]));
    const C1 = letra(menor), C2 = letra(maior);
    const paraObj = (r) => { const o = {}; usar.forEach((c) => { o[c] = cel(r[idx[src(c)] - menor]).trim(); }); if (f.derivar) f.derivar(o); return o; };

    // Sem filtro de dia: lê a aba inteira (só as colunas usadas)
    if (!(f.data && dias && src(f.data) in idx)) return { linhas: (await P.ler(f.aba, C1 + '2:' + C2)).map(paraObj) };

    // Com filtro: lê só a coluna de data e depois SÓ os blocos de linhas desses dias. As linhas da planilha não estão
    // em ordem de data (cada importação vai para o fim), então o mesmo dia pode estar em vários pedaços da aba.
    const alvo = new Set(dias.map(dmy));
    const L = letra(idx[src(f.data)]);
    const col = await P.ler(f.aba, L + '2:' + L);
    const blocos = []; // [linhaInicial, linhaFinal] da planilha
    for (let i = 0; i < col.length; i++) {
      if (!alvo.has(diaDe((col[i] || [])[0]))) continue;
      const lin = i + 2, ult = blocos[blocos.length - 1];
      if (ult && lin - ult[1] <= CFG.JUNTAR_BLOCOS) ult[1] = lin; else blocos.push([lin, lin]);
    }
    if (!blocos.length) return { linhas: [] };
    const faixas = blocos.map(([a, b]) => C1 + a + ':' + C2 + b);
    const tabelas = P.lerVarios ? await P.lerVarios(f.aba, faixas) : await Promise.all(faixas.map((x) => P.ler(f.aba, x)));
    const linhas = [];
    tabelas.forEach((t) => t.forEach((r) => linhas.push(paraObj(r))));
    return { linhas };
  }

  /* ---------- listas e dados do dia ---------- */
  async function listarDias(forcar) {
    if (!forcar) { const c = await cache.ler('dias'); if (c) return c; }
    const { linhas } = await lerAba('aduana', null);
    const cont = {};
    for (const o of linhas) if (norm(o['Estado']) === 'faltante') { const d = diaDe(o['Data auditoria']); if (d) cont[d] = (cont[d] || 0) + 1; }
    const dias = Object.keys(cont).map((d) => ({ dia: d, n: cont[d], t: lerDataHora(d).getTime() })).filter((d) => d.t >= INICIO);
    // dias que já saíram da aba Aduana (arquivados) mas têm FOTO
    if (fotos) {
      try {
        const naAduana = new Set(dias.map((d) => d.dia));
        for (const f of await fotos.listar()) if (!naAduana.has(f.dia) && lerDataHora(f.dia) && lerDataHora(f.dia).getTime() >= INICIO) dias.push({ dia: f.dia, n: f.n, t: lerDataHora(f.dia).getTime(), foto: true });
      } catch (e) { console.warn(e.message); }
    }
    dias.sort((a, b) => b.t - a.t);
    await cache.gravar('dias', dias, CFG.DIAS_CACHE_SEG);
    return (memo.dias = dias);
  }
  /** O dia saiu da aba Aduana e tem foto? Então o painel abre pela foto. */
  async function soNaFoto(dia) {
    const dias = memo.dias || (await listarDias(false));
    const d = dias.find((x) => x.dia === dia);
    return !!(d && d.foto);
  }
  /** Guarda a FOTO do dia (já com Volumoso × Sorting e a conta do carrinho), se todos os pacotes já fecharam a janela. */
  async function tirarFoto(out, origem) {
    if (!fotos || !out.pacotes.length || !out.pacotes.every((p) => p.janelaFechada)) return false;
    const copia = await marcarTipos(JSON.parse(JSON.stringify(out)));
    copia.tiposNaFoto = true;
    await fotos.gravar(out.dia, copia, out.pacotes.length, origem || 'automática');
    return true;
  }

  async function dadosDoDia(dia, forcar, opc) {
    const D = lerDataHora(dia);
    if (!D) throw new Error('Dia inválido: ' + dia);
    if (D.getTime() < INICIO) throw new Error('A base nova começa em ' + CFG.INICIO_NOVA + '.');
    const chave = 'dia:' + dia + ':' + CFG.JANELA_HORAS + 'h:c1' + (NOVA ? ':n1' : ''); // n1 = planilha nova (07/12) // com a janela na chave: mudar a janela recalcula tudo (c1 = com a conta do carrinho, 25/11)
    // dia que já saiu da aba Aduana: abre pela FOTO (mesmo com "Atualizar agora": não há mais o que ler na planilha)
    if (fotos && !(opc && opc.recuperar) && (await soNaFoto(dia))) { const f = await fotos.ler(dia); if (f) return f; }
    if (!forcar) { const c = await cache.ler(chave); if (c) return c; }
    const inicioProc = Date.now();
    const dias = Array.from({ length: CFG.DIAS_LEITURA }, (_, i) => somaDias(D, i));

    // 1) faltantes do dia na Aduana
    const ad = await lerAba('aduana', dias);
    const falt = new Map();
    for (const o of ad.linhas) {
      if (norm(o['Estado']) !== 'faltante' || diaDe(o['Data auditoria']) !== dia) continue;
      const id = String(o['Shipment ID']).trim();
      if (!id) continue;
      if (!falt.has(id)) falt.set(id, { aduana: o, vezes: 0 });
      falt.get(id).vezes++;
    }

    // 2) registros desses pacotes em todas as abas (as abas são lidas ao mesmo tempo)
    const avisos = [];
    const eventos = new Map([...falt.keys()].map((id) => [id, []]));
    const nomes = Object.keys(FONTES);
    const lidas = await Promise.all(nomes.map((fonte) => (fonte === 'aduana' ? ad : lerAba(fonte, FONTES[fonte].data ? dias : null))));
    // Conta de cada gaiola (mesma gaiola, mesmo dia, mesmo auditor) na Auditoria de Carrinho:
    // bipados (Correto / A mais) guardam os IDs (o tipo Volumoso × Sorting é posto depois, com a aba One Bipe); sem bipar = Faltante / Pendente.
    const gaiolas = new Map();
    const chaveGaiola = (o) => [String(o['Gaiola'] || '').trim(), diaDe(o['Data']), String(o['Rep auditoria'] || '').trim()].join('|');
    lidas[nomes.indexOf('carrinho')].linhas.forEach((o) => {
      const id = String(o['Shipment ID'] || '').trim();
      if (!id || !String(o['Gaiola'] || '').trim()) return;
      const k = chaveGaiola(o);
      if (!gaiolas.has(k)) gaiolas.set(k, { bipados: new Set(), sem: new Set(), vol: new Set() });
      const g = gaiolas.get(k);
      const sem = /^(faltante|pendente)/.test(norm(o['Estado']));
      (sem ? g.sem : g.bipados).add(id);
      if (!sem && norm(o['Tipo']).startsWith('volum')) g.vol.add(id); // planilha nova: tipo vem na própria linha
    });
    // A planilha nova apaga o carrinho depois de 48 h: junta com a conta guardada da última vez (Supabase, 180 dias)
    let gaiolasSalvas = {};
    if (NOVA) { try { gaiolasSalvas = (await cache.ler('gaiolas:' + dia)) || {}; } catch (e) { gaiolasSalvas = {}; } }
    const juntarGaiola = (k) => {
      const g = gaiolas.get(k) || { bipados: new Set(), sem: new Set(), vol: new Set() }, s0 = gaiolasSalvas[k];
      if (s0) { (s0.b || []).forEach((x) => g.bipados.add(x)); (s0.s || []).forEach((x) => g.sem.add(x)); (s0.v || []).forEach((x) => g.vol.add(x)); }
      gaiolas.set(k, g);
      return g;
    };
    nomes.forEach((fonte, k) => {
      const f = FONTES[fonte], r = lidas[k];
      if (r.aviso) avisos.push(r.aviso);
      for (const o of r.linhas) {
        const id = String(o[f.id] || '').trim();
        if (!eventos.has(id)) continue;
        const g = (x) => String(o[x] == null ? '' : o[x]).trim();
        const quando = f.quando ? lerDataHora(g(f.quando)) : lerDataHora(g(f.data), f.hora ? g(f.hora) : '');
        if (!quando) continue;
        const texto = f.texto(g);
        eventos.get(id).push({ t: quando.getTime(), fonte, texto, dados: o, chave: fonte + '|' + quando.getTime() + '|' + texto });
      }
    });

    // 3) janela: começa no sorting — 1º bipe do pacote no dia no Histórico (qualquer processo) + JANELA_HORAS
    const pacotes = [];
    for (const [id, x] of falt) {
      const vistos = {};
      const todos = eventos.get(id).sort((a, b) => a.t - b.t).filter((e) => (vistos[e.chave] ? false : (vistos[e.chave] = true)));
      const sort = todos.find((e) => e.fonte === 'historico' && dmy(new Date(e.t)) === dia);
      const inicio = sort ? sort.t : D.getTime();
      const fim = inicio + CFG.JANELA_HORAS * 3600 * 1000;
      const naJanela = todos.filter((e) => e.t >= inicio && e.t <= fim);
      const car = naJanela.filter((e) => e.fonte === 'carrinho').pop(); // a mais recente na janela
      let carrinho = null;
      if (car) {
        const o = car.dados, k = chaveGaiola(o), g = NOVA ? juntarGaiola(k) : gaiolas.get(k);
        carrinho = { auditor: String(o['Rep auditoria'] || '').trim(), gaiola: String(o['Gaiola'] || '').trim(), estado: String(o['Estado'] || '').trim(),
          dia: diaDe(o['Data']), bipados: g ? [...g.bipados] : [], semBipar: g ? g.sem.size : 0 };
        if (NOVA) { // números prontos (sem One Bipe) e a conta guardada para quando a planilha apagar o carrinho
          const vol = g ? [...g.bipados].filter((x) => g.vol.has(x)).length : 0;
          Object.assign(carrinho, { bipados: g ? g.bipados.size : 0, volumoso: vol, sorting: (g ? g.bipados.size : 0) - vol });
          gaiolasSalvas[k] = { b: g ? [...g.bipados] : [], s: g ? [...g.sem] : [], v: g ? [...g.vol] : [] };
        }
      }
      pacotes.push({ carrinho,
        id, dia, aduana: x.aduana, vezesFaltante: x.vezes, temSorting: !!sort, ancora: sort ? sort.chave : null,
        inicio, fim, janelaFechada: Date.now() > fim, eventos: naJanela,
        rota: x.aduana['ID da rota'] || '', horaAduana: x.aduana['Hora'] || '', rep: x.aduana['Rep auditoria'] || '',
      });
    }
    if (NOVA && Object.keys(gaiolasSalvas).length) { try { await cache.gravar('gaiolas:' + dia, gaiolasSalvas, CFG.GAIOLAS_SEG); } catch (e) { avisos.push('Conta da gaiola não foi guardada: ' + e.message); } }
    const out = { dia, geradoEm: Date.now(), segundos: Math.round((Date.now() - inicioProc) / 100) / 10, pacotes, avisos, planilhaNova: NOVA || undefined };
    const recente = Date.now() - D.getTime() < CFG.DIAS_RECENTES * 86400000;
    await cache.gravar(chave, out, recente ? CFG.CACHE_RECENTE_SEG : CFG.CACHE_SEG);
    // Resumo diário (base de semana/mês): regravado sempre que o dia é recalculado
    try { await gravarResumoDias({ [dia]: await linhasResumo(dia, out) }); } catch (e) { out.avisos.push('Resumo diário não foi atualizado: ' + e.message); }
    // FOTO do dia (para sempre): regravada a cada recálculo enquanto o dia ainda está na planilha
    try { out.fotoGuardada = await tirarFoto(out, opc && opc.origem); } catch (e) { out.avisos.push(e.message); }
    return out;
  }

  /* ---------- a planilha avisou que recebeu dados novos ---------- */
  /** Recalcula a lista de dias e os dias mais recentes (enquanto houver tempo) e grava a "versão" que a tela confere. */
  async function prepararRecentes(origem) {
    const t0 = Date.now();
    const dias = await listarDias(true);
    const feitos = [];
    for (const d of dias.filter((x) => !x.foto).slice(0, CFG.PREPARAR_DIAS)) {
      if (feitos.length && Date.now() - t0 > CFG.PREPARAR_TEMPO_MS) break;
      await dadosDoDia(d.dia, true);
      feitos.push(d.dia);
    }
    // fotos que faltam: dias da aba Aduana já encerrados (janela de 48 h + folga) e ainda sem foto — do mais antigo ao mais novo
    const fotografados = [];
    if (fotos) {
      try {
        const comFoto = new Set((await fotos.listar()).map((f) => f.dia));
        const limite = Date.now() - (CFG.JANELA_HORAS + 30) * 3600 * 1000;
        const pend = dias.filter((d) => !d.foto && !comFoto.has(d.dia) && d.t < limite).sort((a, b) => a.t - b.t);
        for (const d of pend.slice(0, CFG.FOTOS_POR_AVISO)) {
          if (Date.now() - t0 > CFG.PREPARAR_TEMPO_MS) break;
          const out = await dadosDoDia(d.dia, true);
          if (out.fotoGuardada) fotografados.push(d.dia);
        }
      } catch (e) { console.warn('Fotos: ' + e.message); }
    }
    const versao = { geradoEm: Date.now(), dias: feitos, fotos: fotografados, origem: String(origem || ''), segundos: Math.round((Date.now() - t0) / 100) / 10 };
    await cache.gravar('versao', versao, 7 * 86400);
    return versao;
  }

  /* ---------- aba Regras ---------- */
  // (07/12) Regras e Classificação manual ficam guardadas no app por 10 min (antes: lidas do Google a cada clique).
  async function lerRegras() {
    if (memo.regras !== undefined) return memo.regras;
    const c = await cache.ler('regras:v1');
    if (c) return (memo.regras = c.lista);
    const lista = await lerRegrasDaPlanilha();
    await cache.gravar('regras:v1', { lista }, 600);
    return (memo.regras = lista);
  }
  async function lerRegrasDaPlanilha() {
    if (!(await P.existe(CFG.ABA_REGRAS))) return (memo.regras = null);
    const v = await P.ler(CFG.ABA_REGRAS, 'A1:Z');
    if (v.length < 2) return (memo.regras = []);
    const idx = {};
    (v[0] || []).forEach((c, i) => { const k = norm(c).split(' (')[0]; if (k && !(k in idx)) idx[k] = i; });
    const g = (r, nome) => (norm(nome) in idx ? cel(r[idx[norm(nome)]]).trim() : '');
    return (memo.regras = v.slice(1).map((r, i) => ({
      linha: i + 2, ordem: Number(String(g(r, 'Ordem')).replace(',', '.')) || 0, codigo: g(r, 'Código').toUpperCase(),
      ligada: !/^(n|nao|não|0|false|desligada)$/i.test(g(r, 'Ligada')), pergunta: g(r, 'Pergunta'), resultado: g(r, 'Resultado'),
      observacao: g(r, 'Observação'), abas: g(r, 'Abas usadas'),
    })).filter((r) => r.codigo).sort((a, b) => a.ordem - b.ordem || a.linha - b.linha));
  }
  async function criarAbaRegras() {
    await cache.gravar('regras:v1', null, 1).catch(() => {});
    if (await P.existe(CFG.ABA_REGRAS)) {
      const v = await P.ler(CFG.ABA_REGRAS, 'A2:A');
      if (v.length) return 'A aba "' + CFG.ABA_REGRAS + '" já tem regras — nada foi alterado.';
    } else await P.criarAba(CFG.ABA_REGRAS, CAB_REGRAS);
    await P.atualizar(CFG.ABA_REGRAS, 'A1', [CAB_REGRAS].concat(REGRAS_INICIAIS));
    return 'Aba "' + CFG.ABA_REGRAS + '" pronta com ' + REGRAS_INICIAIS.length + ' regras.';
  }

  /* ---------- classificação manual ---------- */
  async function lerManual() {
    const c = await cache.ler('manual:v1');
    if (c) return c;
    const m = await lerManualDaPlanilha();
    await cache.gravar('manual:v1', m, 600);
    return m;
  }
  const esquecerManual = () => cache.gravar('manual:v1', null, 1).catch(() => {});
  async function lerManualDaPlanilha() {
    if (!(await P.existe(CFG.ABA_MANUAL))) return {};
    const v = await lerTudo(CFG.ABA_MANUAL, 6);
    const m = {};
    for (const r of v) {
      const id = r[1].trim(), cl = r[2].trim();
      if (!id || !cl) continue;
      m[(diaDe(r[0]) || '*') + '|' + id] = { classificacao: cl, raciocinio: r[3].trim(), quem: r[4].trim(), regraConferida: r[5].trim() };
    }
    return m;
  }
  async function salvarClassificacao(dia, id, classificacao, raciocinio, regraConferida) {
    if (!diaDe(dia) || !/^\d+$/.test(String(id))) throw new Error('Dia ou shipment inválido.');
    if (!(await P.existe(CFG.ABA_MANUAL))) await P.criarAba(CFG.ABA_MANUAL, CAB_MANUAL);
    else if (cel(((await P.ler(CFG.ABA_MANUAL, 'F1'))[0] || [])[0]).trim() !== CAB_MANUAL[5]) await P.atualizar(CFG.ABA_MANUAL, 'F1', [[CAB_MANUAL[5]]]);
    const linha = [diaDe(dia), String(id), String(classificacao || '').trim(), String(raciocinio || '').trim(), quem, ''];
    const v = await lerTudo(CFG.ABA_MANUAL, 6);
    let alvo = 0, antes = null;
    for (let i = v.length - 1; i >= 0; i--) if (diaDe(v[i][0]) === linha[0] && v[i][1].trim() === linha[1]) { alvo = i + 2; antes = v[i]; break; }
    if (regraConferida !== undefined && regraConferida !== null) linha[5] = String(regraConferida).trim();
    else if (antes && antes[2].trim() === linha[2]) linha[5] = antes[5].trim();
    if (alvo) await P.atualizar(CFG.ABA_MANUAL, 'A' + alvo, [linha]);
    else await P.anexar(CFG.ABA_MANUAL, [linha]);
    await esquecerManual();
    return { ok: true, quem: linha[4], regraConferida: linha[5] };
  }

  /** Rota inteira (25/11/2026): grava a mesma classificação em vários pacotes do dia, numa gravação só.
      Pacote que já tem classificação sua no dia é PULADO (não troca). */
  async function salvarClassificacaoLote(dia, ids, classificacao, raciocinio) {
    dia = diaDe(dia); classificacao = String(classificacao || '').trim();
    if (!dia || !classificacao) throw new Error('Dia ou classificação inválidos.');
    ids = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x).trim()))];
    if (!ids.length || ids.length > 3000 || ids.some((x) => !/^\d+$/.test(x))) throw new Error('Lista de pacotes inválida.');
    if (!(await P.existe(CFG.ABA_MANUAL))) await P.criarAba(CFG.ABA_MANUAL, CAB_MANUAL);
    const ja = new Set();
    for (const r of await lerTudo(CFG.ABA_MANUAL, 6)) if (diaDe(r[0]) === dia && r[2].trim()) ja.add(r[1].trim());
    const novos = ids.filter((id) => !ja.has(id));
    const linhas = novos.map((id) => [dia, id, classificacao, String(raciocinio || '').trim(), quem, '']);
    if (linhas.length) { await P.anexar(CFG.ABA_MANUAL, linhas); await esquecerManual(); }
    return { gravados: novos, pulados: ids.length - novos.length, quem };
  }

  /* ---------- regras rodando no servidor (mesmo arquivo da tela) ---------- */
  let _motor = null;
  function motorRegras() {
    if (_motor) return _motor;
    const win = {};
    new Function('window', 'console', codigoRegras)(win, console);
    if (!win.REGRAS) throw new Error('Não consegui carregar as regras (js/faltantes-regras.js).');
    return (_motor = win.REGRAS);
  }
  async function classificarDia(dados) {
    const R = motorRegras();
    const regras = R.montar(await lerRegras());
    return dados.pacotes.map((p0) => {
      const p = JSON.parse(JSON.stringify(p0));
      p.inicio = new Date(p.inicio); p.fim = new Date(p.fim);
      p.eventos.forEach((e) => { e.quando = new Date(e.t); });
      p.ancora = p.eventos.find((e) => e.chave === p.ancora) || null;
      try { return R.classificar(p, regras); } catch (e) { return { resultado: 'Regra em aberto', codigo: '' }; }
    });
  }

  /* ---------- Resumo diário ---------- */
  async function linhasResumo(dia, dados) {
    const res = await classificarDia(dados);
    const quando = agoraTxt();
    return dados.pacotes.map((p, i) => [dia, String(p.id), p.rota || '', ilhaDe(p.rota), p.rep || '', res[i].resultado || '', res[i].codigo || '', p.temSorting ? 'Sim' : 'Não', quando]);
  }
  async function gravarResumoDias(mapa) {
    const dias = Object.keys(mapa);
    if (!dias.length) return 0;
    if (!(await P.existe(ABA_RESUMO))) await P.criarAba(ABA_RESUMO, CAB_RESUMO);
    const atuais = await lerTudo(ABA_RESUMO, CAB_RESUMO.length);
    const outras = atuais.filter((r) => !(diaDe(r[0]) in mapa) && r[1].trim());
    const novas = [].concat(...dias.map((d) => mapa[d]));
    const todas = outras.concat(novas).sort((a, b) => lerDataHora(a[0]) - lerDataHora(b[0]) || String(a[2]).localeCompare(String(b[2])));
    if (todas.length) await P.atualizar(ABA_RESUMO, 'A2', todas);
    if (atuais.length > todas.length) await P.limpar(ABA_RESUMO, 'A' + (todas.length + 2) + ':' + letra(CAB_RESUMO.length - 1) + (atuais.length + 1));
    return novas.length;
  }
  async function diasNoResumo() {
    if (!(await P.existe(ABA_RESUMO))) return {};
    const c = {};
    (await P.ler(ABA_RESUMO, 'A2:A')).forEach((r) => { const d = diaDe((r || [])[0]); if (d) c[d] = (c[d] || 0) + 1; });
    return c;
  }
  /** Preenche no Resumo os dias que estão na planilha e ainda não estão lá (até `segundos`). */
  async function preencherResumo(segundos) {
    const inicio = Date.now();
    const ja = await diasNoResumo();
    const feitos = [];
    const faltam = (await listarDias(false)).filter((d) => !ja[d.dia]);
    for (const d of faltam) {
      if (Date.now() - inicio > (segundos || 40) * 1000) break;
      await dadosDoDia(d.dia, true); // grava o resumo do dia
      feitos.push(d.dia);
    }
    return { dias: feitos, faltam: faltam.length - feitos.length, segundos: Math.round((Date.now() - inicio) / 100) / 10 };
  }

  /* ---------- responsáveis por ilha ---------- */
  async function mapaResponsaveis() {
    const c = await cache.ler('resp:mapa');
    if (c) return c;
    const m = {};
    if (await P.existe(CFG.ABA_RESPONSAVEIS)) {
      for (const r of await lerTudo(CFG.ABA_RESPONSAVEIS, CAB_RESP.length)) {
        const d = diaDe(r[0]), il = r[1].trim().toUpperCase(), nome = r[2].trim();
        if (!d || !il) continue;
        (m[d] = m[d] || {})[il] = nome;
      }
    }
    await cache.gravar('resp:mapa', m, 600);
    return m;
  }
  async function responsaveis(dia) {
    if (!diaDe(dia)) throw new Error('Dia inválido.');
    const [mapa, colab, tipos] = await Promise.all([mapaResponsaveis(), colaboradores(), tiposColaboradores()]);
    const anteriores = Object.keys(mapa).filter((d) => lerDataHora(d) < lerDataHora(dia)).sort((a, b) => lerDataHora(b) - lerDataHora(a));
    const anterior = anteriores.length ? { dia: anteriores[0], mapa: mapa[anteriores[0]] } : null;
    return { dia, ilhas: Object.keys(mapa[dia] || {}).sort(), mapa: mapa[dia] || {}, anterior, colaboradores: colab, tipos };
  }
  async function salvarResponsavel(dia, ilha, nome) {
    dia = diaDe(dia); ilha = String(ilha || '').trim().toUpperCase();
    // ilha = letra (A, B…); função = F:NOME:número (ex.: F:BIPAGEM:1), desde 23/11/2026
    if (!dia || !/^([A-Z]+|F:[A-Z0-9]+:\d{1,2})$/.test(ilha)) throw new Error('Dia ou ilha inválidos.');
    if (!(await P.existe(CFG.ABA_RESPONSAVEIS))) await P.criarAba(CFG.ABA_RESPONSAVEIS, CAB_RESP);
    const linha = [dia, ilha, String(nome || '').trim(), quem, agoraTxt()];
    const v = await lerTudo(CFG.ABA_RESPONSAVEIS, 2);
    let alvo = 0;
    for (let i = v.length - 1; i >= 0; i--) if (diaDe(v[i][0]) === dia && v[i][1].trim().toUpperCase() === ilha) { alvo = i + 2; break; }
    if (alvo) await P.atualizar(CFG.ABA_RESPONSAVEIS, 'A' + alvo, [linha]);
    else await P.anexar(CFG.ABA_RESPONSAVEIS, [linha]);
    const m = await cache.ler('resp:mapa');
    if (m) { (m[dia] = m[dia] || {})[ilha] = linha[2]; await cache.gravar('resp:mapa', m, 600); }
    return { ok: true };
  }
  async function colaboradores() {
    const c = await cache.ler('colab');
    if (c) return c;
    if (!(await P.existe(CFG.ABA_COLABORADORES))) return [];
    const v = await P.ler(CFG.ABA_COLABORADORES, 'A1:Z');
    if (v.length < 2) return [];
    let col = (v[0] || []).findIndex((x) => /nome/i.test(cel(x)));
    if (col < 0) col = 0;
    const nomes = {};
    v.slice(1).forEach((r) => { const n = cel((r || [])[col]).trim(); if (n) nomes[n] = 1; }); // só a coluna Nome (não lê CPF)
    const lista = Object.keys(nomes).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    await cache.gravar('colab', lista, 600);
    return lista;
  }

  /** Nome -> Tipo (DHL, Full, Diaristas) da aba Colaboradores. Lê só as colunas Nome e Tipo (não lê CPF). */
  async function tiposColaboradores() {
    const c = await cache.ler('colab:tipo');
    if (c) return c;
    const t = {};
    if (await P.existe(CFG.ABA_COLABORADORES)) {
      const v = await P.ler(CFG.ABA_COLABORADORES, 'A1:Z');
      const cab = (v[0] || []).map((x) => cel(x).trim().toLowerCase());
      const cN = cab.findIndex((x) => /nome/.test(x)), cT = cab.indexOf('tipo');
      if (cN >= 0 && cT >= 0) v.slice(1).forEach((r) => { const n = cel((r || [])[cN]).trim(), x = cel((r || [])[cT]).trim(); if (n && x && !t[n]) t[n] = x; });
    }
    await cache.gravar('colab:tipo', t, 600);
    return t;
  }

  /* ---------- Volumoso × Sorting (aba One Bipe) ---------- */
  async function idsOneBipe() {
    const c = await cache.ler('onebipe');
    if (c) return c.existe ? new Set(c.ids) : null;
    if (!(await P.existe(CFG.ABA_ONE_BIPE))) { await cache.gravar('onebipe', { existe: false }, 600); return null; }
    const cab = await cabecalho(CFG.ABA_ONE_BIPE);
    let col = cab.findIndex((x) => /shipment/i.test(x));
    if (col < 0) col = Math.min(1, Math.max(0, cab.length - 1));
    const ids = {};
    (await P.ler(CFG.ABA_ONE_BIPE, letra(col) + '2:' + letra(col))).forEach((r) => { const v = cel((r || [])[0]).trim(); if (v) ids[v] = 1; });
    const lista = Object.keys(ids);
    await cache.gravar('onebipe', { existe: true, ids: lista }, 600);
    return new Set(lista);
  }
  /** Planilha nova: IDs Volumoso pela coluna Tipo_pacote da aba Aduana/Auditoria (no lugar da One Bipe). */
  async function idsVolumosoNova() {
    const r = await lerAbaEm(DADOS, FONTES_NOVA.aduana, null);
    return new Set(r.linhas.filter((o) => norm(o['Tipo do pacote']).startsWith('volum')).map((o) => String(o['Shipment ID']).trim()));
  }
  const tipoDe = (ids, id) => (ids ? (ids.has(String(id).trim()) ? 'Volumoso' : 'Sorting') : '');
  async function marcarTipos(dados) {
    if (dados && dados.tiposNaFoto) return dados; // a foto já guardou Volumoso × Sorting e a conta do carrinho
    if (dados && dados.planilhaNova) { // planilha nova: tipo na coluna Tipo_pacote da Aduana; conta da gaiola já em números
      (dados.pacotes || []).forEach((p) => { const t = norm((p.aduana || {})['Tipo do pacote']); p.tipo = t.startsWith('volum') ? 'Volumoso' : t.startsWith('sort') ? 'Sorting' : null; });
      return dados;
    }
    let ids = null;
    try { ids = await idsOneBipe(); } catch (e) { console.warn('One Bipe: ' + e.message); }
    (dados && dados.pacotes || []).forEach((p) => {
      p.tipo = tipoDe(ids, p.id);
      // conta da gaiola: os IDs bipados viram números Volumoso / Sorting (a lista de IDs não vai para a tela)
      if (p.carrinho && Array.isArray(p.carrinho.bipados)) {
        const c = p.carrinho, vol = ids ? c.bipados.filter((x) => ids.has(x)).length : 0;
        p.carrinho = { auditor: c.auditor, gaiola: c.gaiola, estado: c.estado, dia: c.dia, semBipar: c.semBipar,
          volumoso: ids ? vol : null, sorting: ids ? c.bipados.length - vol : null, bipados: c.bipados.length };
      }
    });
    return dados;
  }

  /* ---------- período (semana/mês) ---------- */
  async function resumoPeriodo(ini, fim) {
    const a = lerDataHora(ini), b = lerDataHora(fim);
    if (!a || !b) throw new Error('Período inválido.');
    // dias do período que ainda não estão no Resumo: calcula agora (até ~35 s; o resto na próxima vez)
    let preenchidos = { dias: [], faltam: 0 };
    try {
      const ja = await diasNoResumo();
      const faltando = (await listarDias(false)).filter((d) => !ja[d.dia] && d.t >= a.getTime() && d.t <= b.getTime());
      const t0 = Date.now();
      for (const d of faltando) { if (Date.now() - t0 > 35000) { preenchidos.faltam++; continue; } await dadosDoDia(d.dia, true); preenchidos.dias.push(d.dia); }
    } catch (e) { /* segue com o que já existe */ }
    const [manual, resp, ids, existe] = await Promise.all([lerManual(), mapaResponsaveis(), (NOVA ? idsVolumosoNova() : idsOneBipe()).catch(() => null), P.existe(ABA_RESUMO)]);
    const linhas = [];
    const todas = existe ? await lerTudo(ABA_RESUMO, CAB_RESUMO.length) : [];
    const contagem = {};
    for (const r of todas) {
      const dia = diaDe(r[0]); if (dia) contagem[dia] = (contagem[dia] || 0) + 1;
      const d = lerDataHora(dia);
      if (!d || d < a || d > b || d.getTime() < INICIO) continue;
      const id = r[1].trim();
      const m = manual[dia + '|' + id] || manual['*|' + id];
      const ilha = r[3].trim() || ilhaDe(r[2]);
      linhas.push({ dia, id, rota: r[2], ilha, rep: r[4], regra: r[5], codigo: r[6], sorting: r[7] === 'Sim',
        manual: m && m.classificacao ? m.classificacao : '', resultado: m && m.classificacao ? m.classificacao : r[5],
        responsavel: (resp[dia] || {})[ilha] || '', tipo: tipoDe(ids, id) });
    }
    return { ini: diaDe(ini), fim: diaDe(fim), linhas, diasNoResumo: contagem, faltamNoResumo: preenchidos.faltam };
  }

  /* ---------- recuperar dias arquivados (Administrador, uma vez) ---------- */
  /** Dias com faltantes nas planilhas de arquivo (aba Aduana) e se já têm foto. */
  async function arquivoDias() {
    const linhas = (await lerAba('aduana', null)).linhas; // Base SSP53 (aba Aduana) + arquivos informados
    let naNova = new Set();
    if (DADOS) { const r = await lerAbaEm(DADOS, FONTES_NOVA.aduana, null); naNova = new Set(r.linhas.map((o) => diaDe(o['Data auditoria'])).filter(Boolean)); }
    const cont = {};
    for (const o of linhas) if (norm(o['Estado']) === 'faltante') { const d = diaDe(o['Data auditoria']); if (d) cont[d] = (cont[d] || 0) + 1; }
    let comFoto = new Set();
    if (fotos) comFoto = new Set((await fotos.listar()).map((f) => f.dia));
    return Object.keys(cont).filter((d) => !naNova.has(d)).map((d) => ({ dia: d, n: cont[d], t: lerDataHora(d).getTime(), temFoto: comFoto.has(d) })).sort((a, b) => a.t - b.t);
  }
  /** Calcula o dia lendo a Base SSP53 + os arquivos e guarda a foto. */
  async function fotoDoArquivo(dia) {
    if (!fotos) throw new Error('Fotos não configuradas.');
    const out = await dadosDoDia(diaDe(dia), true, { recuperar: true, origem: 'recuperada dos arquivos' });
    if (!out.pacotes.length) throw new Error('Nenhum faltante encontrado para ' + dia + ' nos arquivos.');
    if (!out.fotoGuardada) throw new Error('O dia ' + dia + ' ainda tem pacotes dentro das 48 h — a foto só é tirada depois.');
    try { await cache.gravar('dias', null, 1); } catch (e) { /* lista refeita na próxima vez */ }
    return { dia: out.dia, n: out.pacotes.length, segundos: out.segundos, avisos: out.avisos };
  }

  /* ---------- carga rápida (07/12): tudo num pedido só; a tela guarda e filtra sozinha ---------- */
  /** Deixa o dia mais leve para a tela: sem a "chave" de cada bipe (a tela refaz) e sem campos vazios. */
  function enxugar(d) {
    for (const p of (d && d.pacotes) || []) {
      for (const e of p.eventos || []) {
        delete e.chave;
        for (const k of Object.keys(e.dados || {})) if (e.dados[k] === '') delete e.dados[k];
      }
    }
    return d;
  }
  const diaPronto = async (dia) => enxugar(await marcarTipos(await dadosDoDia(dia, false)));
  /** Responsáveis de todos os dias + colaboradores (a tela monta qualquer dia sozinha). */
  async function respTodos() {
    const [mapa, colaboradoresLista, tipos] = await Promise.all([mapaResponsaveis(), colaboradores(), tiposColaboradores()]);
    return { mapa, colaboradores: colaboradoresLista, tipos };
  }
  /** Primeira abertura: lista de dias, o dia pedido, classificações, regras e responsáveis — tudo junto. */
  async function carga(diaPedido) {
    const dias = await listarDias(false);
    const dia = (dias.find((d) => d.dia === diaDe(diaPedido)) || dias[0] || {}).dia || null;
    const [dados, manual, regrasLista, resp] = await Promise.all([dia ? diaPronto(dia) : null, lerManual(), lerRegras(), respTodos()]);
    return { servidor: 6, dias, dia, dados, manual, regras: regrasLista, resp, url: P.url, versao: (await cache.ler('versao')) || { geradoEm: 0 } };
  }
  /** Vários dias de uma vez (pré-carga em segundo plano). Para antes de 40 s; os que faltarem a tela pede de novo. */
  async function variosDias(lista, comExtras) {
    const t0 = Date.now(), out = {}, faltam = [];
    for (const d of (Array.isArray(lista) ? lista : []).slice(0, 15)) {
      if (Date.now() - t0 > 40000) { faltam.push(d); continue; }
      try { out[d] = await diaPronto(d); } catch (e) { out[d] = { erro: e.message }; }
    }
    const extras = comExtras ? await Promise.all([listarDias(false), lerManual(), lerRegras(), respTodos()]) : null;
    return { dias: out, faltam, ...(extras ? { lista: extras[0], manual: extras[1], regras: extras[2], resp: extras[3] } : {}) };
  }

  /* ---------- funções chamadas pela tela (mesmos nomes do antigo Apps Script) ---------- */
  return {
    painelListarDias: (forcar) => listarDias(!!forcar),
    /** Barato: só lê no cache quando foi a última preparação (a tela confere a cada 1 min). */
    painelVersao: async () => (await cache.ler('versao')) || { geradoEm: 0, dias: [] },
    prepararRecentes,
    painelCarga: async (dia) => JSON.stringify(await carga(dia)),
    painelVariosDias: async (lista, comExtras) => JSON.stringify(await variosDias(lista, !!comExtras)),
    painelRespTodos: async () => respTodos(),
    painelDadosDoDia: async (dia, forcar) => {
      const d = await marcarTipos(await dadosDoDia(dia, !!forcar));
      const [manual, regras] = await Promise.all([lerManual(), lerRegras()]);
      return JSON.stringify({ servidor: 5, dados: d, manual, regras, url: P.url });
    },
    painelSalvarClassificacao: salvarClassificacao,
    painelSalvarClassificacaoLote: salvarClassificacaoLote,
    painelResumoPeriodo: async (ini, fim) => JSON.stringify(await resumoPeriodo(ini, fim)),
    painelResponsaveis: async (dia) => JSON.stringify(await responsaveis(dia)),
    painelSalvarResponsavel: salvarResponsavel,
    painelPreencherResumo: () => preencherResumo(45),
    painelCriarAbaRegras: criarAbaRegras,
    painelArquivoDias: async () => arquivoDias(),
    painelFotoArquivo: async (dia) => fotoDoArquivo(dia),
    // para os testes
    _interno: { lerAba, dadosDoDia, listarDias, classificarDia, diasNoResumo, tirarFoto },
  };
}

module.exports = { criarNucleo, CFG, FONTES, letra, diaDe, lerDataHora };
