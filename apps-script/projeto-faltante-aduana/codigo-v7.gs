// =====================================================================
//  PROJETO FALTANTE ADUANA - código completo
//  Planilha: Projeto_Faltante_Aduana
//    - atualizarAduana ............ a cada 5 min: abas "Aduana/Auditoria" e "Faltante Aduana",
//                                   só com Estado "Faltante" ou "A mais" (origem: Query_Aduana)
//    - importarConteinerizacao .... a cada 15 min: aba "Conteinerização" (query do Labor)
//    - atualizarSolucaoProblema ... a cada 15 min: aba "Solução de Problema" (origem: Query_PS)
//    - atualizarInventario ........ a cada 15 min: aba "Inventário" (origem: Query_Inventário)
//    - atualizarAuditoriaCarrinho . a cada 15 min: aba "Auditoria de Carrinho"
//                                   (origem: Query_Auditoria de Carrinho)
//    - limpezaDiaria .............. todo dia às 4h: na Conteinerização, Solução de Problema,
//                                   Inventário e Auditoria de Carrinho, depois de 48h mantém
//                                   só os pacotes que estão na "Faltante Aduana"
//    - AVISO AO APP (v7, 07/12/2026): quando entra dado novo na Aduana, Conteinerização, Solução de
//                                   Problema ou Auditoria de Carrinho, avisa o app Gestão de Processo e
//                                   Qualidade, que recalcula os dias recentes; o painel aberto se atualiza
//                                   sozinho em até 1 min. Precisa das propriedades do script APP_URL e
//                                   FALTANTES_SEGREDO (mesmos valores do script da Base SSP53).
//                                   Teste: rode testarAvisoApp.
//    - atualizarColaboradores ..... a cada 1 hora: aba "Colaboradores" (arquivo colaboradores.gs, desde 21/12/2026)
//  Para ligar tudo de uma vez, rode criarTodosGatilhos (uma vez).
// =====================================================================


// Rode UMA vez: apaga os gatilhos deste projeto e cria os 7 de novo
function criarTodosGatilhos() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('atualizarAduana').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('importarConteinerizacao').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('atualizarSolucaoProblema').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('atualizarInventario').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('atualizarAuditoriaCarrinho').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('limpezaDiaria').timeBased().everyDays(1).atHour(4).create();
  ScriptApp.newTrigger('atualizarColaboradores').timeBased().everyHours(1).create(); // colaboradores.gs
  console.log('Gatilhos criados: Aduana a cada 5 min, Conteinerização, Solução de Problema, Inventário e Auditoria de Carrinho a cada 15 min, limpeza todo dia às 4h, Colaboradores a cada hora');
}


// =====================================================================
//  ADUANA - a cada 5 minutos, confere a extração do dia e alimenta DUAS abas em paralelo,
//  as duas só com os pacotes de Estado "Faltante" ou "A mais":
//    1) "Aduana/Auditoria"
//    2) "Faltante Aduana" (usada também pela limpeza da Conteinerização)
//  Origem: Query_Aduana, aba "Aduana" (extração do BigQuery, só traz o dia de hoje)
//  Os dias anteriores ficam guardados nas duas abas.
// =====================================================================
const ADU_ORIGEM_ID  = '1n2A4d_ORPusWxID2Ll76TLFQD8CN1NYwagbkv6eGwmI'; // Query_Aduana
const ADU_ORIGEM_GID = 2003348299;                                     // aba "Aduana"
const ADU_DESTINO_ID = '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc'; // Projeto_Faltante_Aduana


const ADU_DESTINOS = [
  { nome: 'Aduana/Auditoria', gid: 0,          estados: ['Faltante', 'A mais'] },
  { nome: 'Faltante Aduana',  gid: 1069362941, estados: ['Faltante', 'A mais'] },
];


// Colunas que identificam um mesmo registro (o status pode mudar ao longo do dia)
const ADU_CHAVE_COLUNAS = ['Shipment_ID', 'Placa', 'ID_rota', 'Data'];


// Chamada pelo gatilho: lê a extração uma vez e atualiza as duas abas
function atualizarAduana() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) return; // evita duas execuções ao mesmo tempo


  try {
    const origem = aduAbaPorGid(SpreadsheetApp.openById(ADU_ORIGEM_ID), ADU_ORIGEM_GID);


    // A extração do BigQuery só muda quando é atualizada (por volta de 1 vez por hora).
    // Confere uma "assinatura" leve (tamanho + primeiras e última linha); se nada mudou, sai rápido.
    const props = PropertiesService.getScriptProperties();
    const assinatura = aduAssinatura(origem);
    if (assinatura === props.getProperty('aduAssinatura')) { console.log('Aduana: extração sem mudança desde a última leitura'); return; }


    const dados = origem.getDataRange().getDisplayValues();
    if (dados.length < 2) { console.log('Aduana: extração vazia, nada a fazer'); return; }


    const planilha = SpreadsheetApp.openById(ADU_DESTINO_ID);
    const erros = [];
    ADU_DESTINOS.forEach(cfg => {
      try {
        aduSincronizar(dados, aduAbaPorGid(planilha, cfg.gid), cfg);
      } catch (e) {
        erros.push(cfg.nome + ': ' + e.message); // uma aba com problema não impede a outra
      }
    });
    if (erros.length) throw new Error(erros.join(' | '));
    props.setProperty('aduAssinatura', assinatura); // só marca como lida se as duas abas deram certo
    painelMarcar('aduana');
  } finally {
    lock.releaseLock();
  }
  painelAvisarPendente(); // fora da trava: avisa o app (se entrou dado novo)
}


// OPCIONAL, rode UMA vez: tira da aba "Aduana/Auditoria" as linhas antigas que não são
// Faltante nem A mais (as "Correto" que vieram da base anterior). Também apaga as colunas
// vazias à direita, para a planilha ocupar menos espaço.
function limparCorretosAduanaAuditoria() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) throw new Error('Outra atualização está rodando. Tente de novo em alguns minutos.');
  try {
    const aba = aduAbaPorGid(SpreadsheetApp.openById(ADU_DESTINO_ID), 0);
    const ultima = aba.getLastRow();
    if (ultima < 2) { console.log('Aduana/Auditoria: aba vazia, nada a limpar'); return; }
    const nCol = aba.getLastColumn();
    const cab = aba.getRange(1, 1, 1, nCol).getValues()[0].map(c => String(c).trim());
    const idxEstado = cab.indexOf('Estado');
    if (idxEstado === -1) throw new Error('Coluna "Estado" não encontrada na aba Aduana/Auditoria.');


    const aceitos = ['Faltante', 'A mais'].map(aduNormalizar);
    const dados = aba.getRange(2, 1, ultima - 1, nCol).getValues();
    const manter = dados.filter(l => aceitos.includes(aduNormalizar(l[idxEstado])));


    aba.getRange(2, 1, ultima - 1, nCol).clearContent();
    if (manter.length) aba.getRange(2, 1, manter.length, nCol).setValues(manter);
    const linhasFinais = manter.length + 2; // cabeçalho + dados + 1 linha livre
    if (aba.getMaxRows() > linhasFinais) aba.deleteRows(linhasFinais + 1, aba.getMaxRows() - linhasFinais);
    if (aba.getMaxColumns() > nCol) aba.deleteColumns(nCol + 1, aba.getMaxColumns() - nCol);
    PropertiesService.getScriptProperties().deleteProperty('aduAssinatura'); // a próxima leitura é completa
    console.log('Aduana/Auditoria: ' + (dados.length - manter.length) + ' linhas removidas, ' + manter.length + ' mantidas (Faltante/A mais)');
  } finally {
    lock.releaseLock();
  }
}


// Força a leitura completa na próxima vez (use se alguém mexer à mão nas abas)
function forcarAtualizacaoAduana() {
  PropertiesService.getScriptProperties().deleteProperty('aduAssinatura');
  atualizarAduana();
}


// Resumo leve da extração: quantidade de linhas, as 3 primeiras linhas de dados e a última
function aduAssinatura(origem) {
  const ult = origem.getLastRow();
  const nc = origem.getLastColumn();
  if (ult < 2 || nc < 1) return 'vazia';
  const topo = origem.getRange(1, 1, Math.min(4, ult), nc).getDisplayValues();
  const fim = origem.getRange(ult, 1, 1, nc).getDisplayValues();
  const texto = ult + '|' + JSON.stringify(topo) + '|' + JSON.stringify(fim);
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, texto));
}


// Acrescenta as linhas novas (respeitando o filtro de Estado) e atualiza as que já existem
function aduSincronizar(dados, destino, cfg) {
  const cab = dados[0].map(c => String(c).trim());
  const nCol = cab.length;
  const idxChave = ADU_CHAVE_COLUNAS.map(nome => {
    const i = cab.indexOf(nome);
    if (i === -1) throw new Error('Coluna "' + nome + '" não encontrada. Cabeçalhos da origem: ' + cab.join(' | '));
    return i;
  });
  const chaveDe = l => idxChave.map(i => String(l[i]).trim()).join('|');
  const idxEstado = cab.indexOf('Estado');
  if (cfg.estados && idxEstado === -1) throw new Error('Coluna "Estado" não encontrada. Cabeçalhos da origem: ' + cab.join(' | '));
  const estadosAceitos = cfg.estados ? cfg.estados.map(aduNormalizar) : null;


  const cabDestino = [...cab, 'Atualizado em', 'Chave'];
  const colChave = cabDestino.length;
  if (destino.getLastRow() === 0) {
    if (destino.getMaxColumns() < colChave) destino.insertColumnsAfter(destino.getMaxColumns(), colChave - destino.getMaxColumns());
    destino.getRange(1, 1, 1, colChave).setValues([cabDestino]).setFontWeight('bold');
    destino.setFrozenRows(1);
    // IDs e placa como texto (não viram número nem notação científica)
    ['Shipment_ID', 'Placa', 'ID_rota', 'Rep_auditoria', 'Rep_carrinho'].forEach(nome => {
      const c = cab.indexOf(nome);
      if (c !== -1) destino.getRange(2, c + 1, destino.getMaxRows() - 1, 1).setNumberFormat('@');
    });
    destino.getRange(2, colChave, destino.getMaxRows() - 1, 1).setNumberFormat('@');
  }


  // Onde está cada chave no destino
  const ultima = destino.getLastRow();
  const posicao = {};
  if (ultima > 1) {
    destino.getRange(2, colChave, ultima - 1, 1).getValues()
      .forEach((l, i) => { if (l[0] !== '') posicao[l[0]] = i + 2; });
  }


  // Separa o que já existe (atualiza) do que é novo (acrescenta)
  const agora = new Date();
  const atualizacoes = {};
  const novas = [];
  const vistas = {};
  for (const l of dados.slice(1)) {
    if (l.every(c => String(c).trim() === '')) continue;
    const k = chaveDe(l);
    if (vistas[k]) continue; // mesma chave duas vezes na extração: fica a primeira (a mais recente)
    vistas[k] = true;
    const linha = [...l.slice(0, nCol), agora, k];
    if (posicao[k]) {
      atualizacoes[posicao[k]] = linha; // já está na aba: atualiza (mesmo que o Estado tenha virado "Correto")
    } else if (!estadosAceitos || estadosAceitos.includes(aduNormalizar(l[idxEstado]))) {
      novas.push(linha);
    }
  }


  // As atualizações são sempre do dia, que fica no fim da aba: regrava esse trecho de uma vez
  const linhasAtualizar = Object.keys(atualizacoes).map(Number);
  if (linhasAtualizar.length) {
    const primeira = Math.min(...linhasAtualizar);
    const bloco = destino.getRange(primeira, 1, ultima - primeira + 1, colChave).getDisplayValues();
    linhasAtualizar.forEach(r => { bloco[r - primeira] = atualizacoes[r]; });
    destino.getRange(primeira, 1, bloco.length, colChave).setValues(bloco);
  }


  if (novas.length) {
    const inicio = destino.getLastRow() + 1;
    const faltam = inicio + novas.length - 1 - destino.getMaxRows();
    if (faltam > 0) destino.insertRowsAfter(destino.getMaxRows(), faltam);
    destino.getRange(inicio, 1, novas.length, colChave).setValues(novas);
  }


  console.log(cfg.nome + ': ' + novas.length + ' linhas novas, ' + linhasAtualizar.length + ' já existentes atualizadas');
}


function aduNormalizar(s) {
  return String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
}


function aduAbaPorGid(planilha, gid) {
  const aba = planilha.getSheets().find(s => s.getSheetId() === gid);
  if (!aba) throw new Error('Aba com gid=' + gid + ' não encontrada em "' + planilha.getName() + '".');
  return aba;
}






// =====================================================================
//  IMPORTAÇÃO DA CONTEINERIZAÇÃO - a cada 15 minutos
//  Copia para a aba "Conteinerização" as linhas novas da query do Labor
//  (a query apaga os dados a cada ~6 horas; aqui eles ficam guardados).
//  Colunas: Data ... Origem (9 da query) + Importado em + Chave
// =====================================================================
const IMPC_LABOR_ID   = '1O4clXDtcty6TiCVsBXFu0I45Hv9LSysBoI70M4Kd6qc'; // query do Labor
const IMPC_LABOR_GID  = 0;                                              // aba "ExtPacotes"
const IMPC_DESTINO_ID = '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc'; // Projeto_Faltante_Aduana
const IMPC_DESTINO_GID = 1962348284;                                    // aba "Conteinerização"
const IMPC_COLUNAS    = 9;                                              // Data ... Origem
const IMPC_HISTORICO_ID = '1m2rcujuC2w5qIsrm81nBdTgJxZv3HuukhMTtQBmIH8E'; // Base SSP53 (só para completar o buraco)


function importarConteinerizacao() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) return; // espera a outra atualização terminar


  try {
    const labor = impcAbaPorGid(SpreadsheetApp.openById(IMPC_LABOR_ID), IMPC_LABOR_GID);
    const ultLabor = labor.getLastRow();
    if (ultLabor < 2) { console.log('Conteinerização: query vazia (acabou de zerar), nada a fazer'); return; }
    const dados = labor.getRange(1, 1, ultLabor, IMPC_COLUNAS).getDisplayValues();


    const destino = impcAbaPorGid(SpreadsheetApp.openById(IMPC_DESTINO_ID), IMPC_DESTINO_GID);
    const existentes = impcChavesExistentes(destino, dados[0]);


    const agora = new Date();
    const vistos = {};
    const novas = [];
    for (const l of dados.slice(1)) {
      if (l.every(c => String(c).trim() === '')) continue;
      const k = impcChave(l); // mesma chave do Histórico da Base SSP53
      vistos[k] = (vistos[k] || 0) + 1;
      if (vistos[k] <= (existentes[k] || 0)) continue; // já importada
      novas.push([...l, agora, k]);
    }


    impcGravar(destino, novas);
    if (novas.length) painelMarcar('conteinerizacao');
    console.log('Conteinerização: ' + novas.length + ' linhas novas (' + (dados.length - 1) + ' na query)');
  } finally {
    lock.releaseLock();
  }
  painelAvisarPendente(); // fora da trava: avisa o app (se entrou dado novo)
}


// Rode UMA vez: completa o período em que a aba ficou sem atualizar, usando o Histórico da Base SSP53
function completarConteinerizacaoPeloHistorico() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) return;


  try {
    const destino = impcAbaPorGid(SpreadsheetApp.openById(IMPC_DESTINO_ID), IMPC_DESTINO_GID);
    const ultDest = destino.getLastRow();
    if (ultDest < 2) throw new Error('A aba Conteinerização está vazia. Rode importarConteinerizacao primeiro.');
    const ultimaData = impcData(destino.getRange(ultDest, 1).getValue()); // data da última linha antes do buraco
    const existentes = impcChavesExistentes(destino, null);


    const hist = SpreadsheetApp.openById(IMPC_HISTORICO_ID).getSheetByName('Histórico');
    const ultHist = hist.getLastRow();
    const qtd = Math.min(100000, ultHist - 1); // últimas 100 mil linhas (~4 dias)
    const linhas = hist.getRange(ultHist - qtd + 1, 1, qtd, IMPC_COLUNAS + 2).getDisplayValues();


    const agora = new Date();
    const novas = [];
    for (const l of linhas) {
      const k = l[IMPC_COLUNAS + 1];
      const data = impcData(l[0]);
      if (!k || existentes[k] || !data || data < ultimaData) continue;
      existentes[k] = 1;
      novas.push([...l.slice(0, IMPC_COLUNAS), agora, k]);
    }
    impcGravar(destino, novas);
    console.log('Conteinerização: ' + novas.length + ' linhas trazidas do Histórico para completar o período');
  } finally {
    lock.releaseLock();
  }
}


// Lê as chaves que já estão na aba (cria o cabeçalho se a aba estiver vazia)
function impcChavesExistentes(destino, cabOrigem) {
  const colChave = IMPC_COLUNAS + 2;
  if (destino.getLastRow() === 0 && cabOrigem) {
    destino.getRange(1, 1, 1, colChave).setValues([[...cabOrigem, 'Importado em', 'Chave']]).setFontWeight('bold');
    destino.setFrozenRows(1);
  }
  const ultima = destino.getLastRow();
  const existentes = {};
  if (ultima > 1) {
    destino.getRange(2, colChave, ultima - 1, 1).getValues().flat()
      .forEach(k => { if (k !== '') existentes[k] = (existentes[k] || 0) + 1; });
  }
  return existentes;
}


function impcGravar(destino, novas) {
  if (!novas.length) return;
  const inicio = destino.getLastRow() + 1;
  const faltam = inicio + novas.length - 1 - destino.getMaxRows();
  if (faltam > 0) destino.insertRowsAfter(destino.getMaxRows(), faltam);
  destino.getRange(inicio, 1, novas.length, IMPC_COLUNAS + 2).setValues(novas);
}


function impcChave(linha) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, linha.join('\u241F'));
  return Utilities.base64Encode(bytes);
}


// Aceita data do Google ou texto "dd/mm/aaaa"; devolve só o dia (sem hora)
function impcData(v) {
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}


function impcAbaPorGid(planilha, gid) {
  const aba = planilha.getSheets().find(s => s.getSheetId() === gid);
  if (!aba) throw new Error('Aba com gid=' + gid + ' não encontrada em "' + planilha.getName() + '".');
  return aba;
}






// =====================================================================
//  BASES DO DIA (Solução de Problema e Inventário) - a cada 15 minutos
//  As duas origens são extrações do BigQuery que só trazem o dia de hoje. Cada registro
//  entra uma vez e é atualizado enquanto aparecer na origem (status, fechamento etc.).
//  Colunas no destino: as da origem + Importado em (1ª vez) + Atualizado em (última) + Chave
// =====================================================================
const BASES_DESTINO_ID = '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc'; // Projeto_Faltante_Aduana
const BASES_FUSO       = 'America/Sao_Paulo';
const PS_DESTINO_GID   = 1524145300;                                     // aba "Solução de Problema"
const INV_DESTINO_GID  = 1147984871;                                     // aba "Inventário"


const BASES = {
  ps: {
    nome: 'Solução de Problema',
    origemId: '1MiNW6gAihJlIicggZU8DmHc07pqYLlTBPNV7od9jn1Q', origemGid: 25297869,   // Query_PS, aba "PS"
    destinoGid: PS_DESTINO_GID,
    chave: ['ID_caso'],                                   // identifica cada caso
    colsTexto: ['ID_caso', 'ID_do_pacote'],
  },
  inventario: {
    nome: 'Inventário',
    origemId: '1pbE_-R0eRcKFXALrcbgzrOTOuhAaayBjrlDf28rgVW0', origemGid: 1387915286, // Query_Inventário, aba "Inventário"
    destinoGid: INV_DESTINO_GID,
    chave: ['Shipment_ID', 'ID_inventario', 'Data'],      // um pacote em um inventário, no dia
    colsTexto: ['Shipment_ID', 'ID_inventario'],
  },
};


// Chamadas pelos gatilhos
function atualizarSolucaoProblema() { basesSincronizar(BASES.ps); }
function atualizarInventario()      { basesSincronizar(BASES.inventario); }


function basesSincronizar(cfg) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) return; // espera a outra atualização terminar


  try {
    const origem = aduAbaPorGid(SpreadsheetApp.openById(cfg.origemId), cfg.origemGid);


    // Só lê tudo se a extração mudou desde a última vez
    const props = PropertiesService.getScriptProperties();
    const chaveProp = 'assinatura_' + cfg.destinoGid;
    const assinatura = aduAssinatura(origem);
    if (assinatura === props.getProperty(chaveProp)) { console.log(cfg.nome + ': extração sem mudança'); return; }


    const dados = origem.getDataRange().getDisplayValues();
    if (dados.length < 2) { console.log(cfg.nome + ': extração vazia, nada a fazer'); return; }


    const cab = dados[0].map(c => String(c).trim());
    const nCol = cab.length;
    const idxChave = cfg.chave.map(nome => {
      const i = cab.indexOf(nome);
      if (i === -1) throw new Error('Coluna "' + nome + '" não encontrada. Cabeçalhos da origem: ' + cab.join(' | '));
      return i;
    });


    const destino = aduAbaPorGid(SpreadsheetApp.openById(BASES_DESTINO_ID), cfg.destinoGid);
    const colImport = nCol + 1, colChave = nCol + 3;
    if (destino.getLastRow() === 0) {
      if (destino.getMaxColumns() < colChave) destino.insertColumnsAfter(destino.getMaxColumns(), colChave - destino.getMaxColumns());
      destino.getRange(1, 1, 1, colChave).setValues([[...cab, 'Importado em', 'Atualizado em', 'Chave']]).setFontWeight('bold');
      destino.setFrozenRows(1);
      [...cfg.colsTexto.map(n => cab.indexOf(n) + 1).filter(c => c > 0), colChave]
        .forEach(c => destino.getRange(2, c, destino.getMaxRows() - 1, 1).setNumberFormat('@'));
    }


    // Onde está cada registro no destino
    const ultima = destino.getLastRow();
    const posicao = {};
    if (ultima > 1) {
      destino.getRange(2, colChave, ultima - 1, 1).getDisplayValues()
        .forEach((l, i) => { if (l[0] !== '') posicao[l[0]] = i + 2; });
    }


    // Data e hora como texto, para a limpeza saber exatamente quando o registro entrou
    const agora = Utilities.formatDate(new Date(), BASES_FUSO, 'dd/MM/yyyy HH:mm:ss');
    const atualizacoes = {};
    const novas = [];
    const vistos = {};
    for (const l of dados.slice(1)) {
      const k = idxChave.map(i => String(l[i]).trim()).join('|');
      if (!k.replace(/\|/g, '') || vistos[k]) continue; // sem chave ou repetido: fica o primeiro (o mais recente)
      vistos[k] = true;
      const base = l.slice(0, nCol);
      if (posicao[k]) atualizacoes[posicao[k]] = [...base, null, agora, k]; // "Importado em" é mantido
      else novas.push([...base, agora, agora, k]);
    }


    // As atualizações são do dia, que fica no fim da aba: regrava esse trecho de uma vez
    const linhasAtualizar = Object.keys(atualizacoes).map(Number);
    if (linhasAtualizar.length) {
      const primeira = Math.min(...linhasAtualizar);
      const bloco = destino.getRange(primeira, 1, ultima - primeira + 1, colChave).getDisplayValues();
      linhasAtualizar.forEach(r => {
        const linha = atualizacoes[r];
        linha[colImport - 1] = bloco[r - primeira][colImport - 1];
        bloco[r - primeira] = linha;
      });
      destino.getRange(primeira, 1, bloco.length, colChave).setValues(bloco);
    }


    if (novas.length) {
      const inicio = destino.getLastRow() + 1;
      const faltam = inicio + novas.length - 1 - destino.getMaxRows();
      if (faltam > 0) destino.insertRowsAfter(destino.getMaxRows(), faltam);
      destino.getRange(inicio, 1, novas.length, colChave).setValues(novas);
    }


    props.setProperty(chaveProp, assinatura);
    if ((novas.length || linhasAtualizar.length) && cfg !== BASES.inventario) painelMarcar(cfg.nome); // o inventário do painel vem da Base SSP53
    console.log(cfg.nome + ': ' + novas.length + ' novos, ' + linhasAtualizar.length + ' atualizados (' + (dados.length - 1) + ' na extração)');
  } finally {
    lock.releaseLock();
  }
  painelAvisarPendente(); // fora da trava: avisa o app (se entrou dado novo)
}




// =====================================================================
//  AUDITORIA DE CARRINHO - a cada 15 minutos
//  Origem: Query_Auditoria de Carrinho (extração do BigQuery, só traz o dia de hoje).
//  Aqui o mesmo pacote pode aparecer mais de uma vez no dia (uma gaiola auditada de novo
//  gera outra linha) e a origem não tem um código único por auditoria. Por isso, o dia de
//  hoje é sempre regravado igual à extração; os dias anteriores ficam guardados como estão.
//  Colunas no destino: as da origem + Importado em (data e hora da auditoria) + Atualizado em
// =====================================================================
const CARR_ORIGEM_ID   = '1EXlDZ0O6Aoc8qmgpfAyNwVk7jmragqjBiJql3XbBCdI'; // Query_Auditoria de Carrinho
const CARR_ORIGEM_GID  = 1706351715;                                     // aba "Auditoria de Carrinho"
const CARR_DESTINO_GID = 921019687;                                      // aba "Auditoria de Carrinho"


function atualizarAuditoriaCarrinho() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) return; // espera a outra atualização terminar


  try {
    const origem = aduAbaPorGid(SpreadsheetApp.openById(CARR_ORIGEM_ID), CARR_ORIGEM_GID);


    // Só lê tudo se a extração mudou desde a última vez
    const props = PropertiesService.getScriptProperties();
    const chaveProp = 'assinatura_' + CARR_DESTINO_GID;
    const assinatura = aduAssinatura(origem);
    if (assinatura === props.getProperty(chaveProp)) { console.log('Auditoria de Carrinho: extração sem mudança'); return; }


    const dados = origem.getDataRange().getDisplayValues();
    if (dados.length < 2) { console.log('Auditoria de Carrinho: extração vazia, nada a fazer'); return; }


    const cab = dados[0].map(c => String(c).trim());
    const nCol = cab.length;
    const iData = cab.indexOf('Data'), iHora = cab.indexOf('Hora'), iId = cab.indexOf('Shipment_ID');
    if (iData === -1 || iHora === -1 || iId === -1) throw new Error('Colunas Shipment_ID, Data e Hora precisam existir. Cabeçalhos da origem: ' + cab.join(' | '));


    // Linhas do dia, da mais antiga para a mais nova (a origem vem da mais nova para a mais antiga)
    const agora = Utilities.formatDate(new Date(), BASES_FUSO, 'dd/MM/yyyy HH:mm:ss');
    const linhas = dados.slice(1)
      .filter(l => String(l[iId]).trim() !== '')
      .reverse()
      .map(l => [...l.slice(0, nCol), String(l[iData]).trim() + ' ' + String(l[iHora]).trim(), agora]);
    const datas = new Set(linhas.map(l => String(l[iData]).trim()));


    const destino = aduAbaPorGid(SpreadsheetApp.openById(BASES_DESTINO_ID), CARR_DESTINO_GID);
    const nDest = nCol + 2;
    if (destino.getLastRow() === 0) {
      if (destino.getMaxColumns() < nDest) destino.insertColumnsAfter(destino.getMaxColumns(), nDest - destino.getMaxColumns());
      destino.getRange(1, 1, 1, nDest).setValues([[...cab, 'Importado em', 'Atualizado em']]).setFontWeight('bold');
      destino.setFrozenRows(1);
      destino.getRange(2, iId + 1, destino.getMaxRows() - 1, 1).setNumberFormat('@'); // Shipment_ID como texto
    }


    // O dia (ou dias) que está na extração fica no fim da aba: acha onde ele começa
    const ultima = destino.getLastRow();
    let inicio = ultima + 1;
    if (ultima > 1) {
      const datasDestino = destino.getRange(2, iData + 1, ultima - 1, 1).getDisplayValues();
      while (inicio > 2 && datas.has(String(datasDestino[inicio - 3][0]).trim())) inicio--;
    }


    // Regrava esse trecho com a extração atual
    const fimNovo = inicio + linhas.length - 1;
    if (fimNovo > destino.getMaxRows()) destino.insertRowsAfter(destino.getMaxRows(), fimNovo - destino.getMaxRows());
    if (linhas.length) destino.getRange(inicio, 1, linhas.length, nDest).setValues(linhas);
    if (ultima > fimNovo) destino.getRange(fimNovo + 1, 1, ultima - fimNovo, nDest).clearContent(); // sobrou do trecho antigo


    props.setProperty(chaveProp, assinatura);
    painelMarcar('carrinho');
    console.log('Auditoria de Carrinho: ' + linhas.length + ' linhas do dia regravadas (' + (inicio - 2) + ' de dias anteriores mantidas)');
  } finally {
    lock.releaseLock();
  }
  painelAvisarPendente(); // fora da trava: avisa o app (se entrou dado novo)
}




// =====================================================================
//  LIMPEZA DIÁRIA - todo dia, de madrugada
//  Nas abas "Conteinerização", "Solução de Problema", "Inventário" e "Auditoria de Carrinho":
//  depois que uma linha fica mais velha
//  que LIMP_HORAS_MANTER (contando pela coluna "Importado em"), ela só continua na aba se o
//  pacote estiver na aba "Faltante Aduana" (Faltante ou A mais). As linhas recentes ficam
//  todas, porque a aduana acontece depois e o pacote ainda pode aparecer lá.
// =====================================================================
const LIMP_PLANILHA_ID  = '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc'; // Projeto_Faltante_Aduana
const LIMP_FALTANTE_GID = 1069362941;                                     // aba "Faltante Aduana"
const LIMP_HORAS_MANTER = 48;                                             // janela em que tudo é mantido
const LIMP_ABAS = [
  { nome: 'Conteinerização',     gid: 1962348284, colId: 'IdPacote',     colImport: 'Importado em' },
  { nome: 'Solução de Problema', gid: PS_DESTINO_GID,  colId: 'ID_do_pacote', colImport: 'Importado em' },
  { nome: 'Inventário',          gid: INV_DESTINO_GID, colId: 'Shipment_ID',  colImport: 'Importado em' },
  { nome: 'Auditoria de Carrinho', gid: CARR_DESTINO_GID, colId: 'Shipment_ID', colImport: 'Importado em' },
];


// Chamada pelo gatilho: limpa as abas (se uma der problema, as outras continuam)
function limpezaDiaria() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4 * 60 * 1000)) throw new Error('Outra atualização está rodando. A limpeza fica para a próxima.');
  try {
    const planilha = SpreadsheetApp.openById(LIMP_PLANILHA_ID);


    // Todos os pacotes que estão na aba Faltante Aduana (Faltante e A mais)
    const abaFalt = limpAbaPorGid(planilha, LIMP_FALTANTE_GID);
    const ultFalt = abaFalt.getLastRow();
    if (ultFalt < 2) throw new Error('A aba Faltante Aduana está vazia. Nada foi apagado, por segurança.');
    const faltantes = new Set(abaFalt.getRange(2, 1, ultFalt - 1, 1).getDisplayValues()
      .map(l => String(l[0]).trim()).filter(Boolean));


    const erros = [];
    LIMP_ABAS.forEach(cfg => {
      try { limparAba(limpAbaPorGid(planilha, cfg.gid), cfg, faltantes); }
      catch (e) { erros.push(cfg.nome + ': ' + e.message); }
    });
    if (erros.length) throw new Error(erros.join(' | '));
  } finally {
    lock.releaseLock();
  }
}


// Atalhos para rodar a limpeza de uma aba só, pelo editor
function limparConteinerizacao() { limpezaDiariaDe('Conteinerização'); }
function limparSolucaoProblema() { limpezaDiariaDe('Solução de Problema'); }
function limparInventario()      { limpezaDiariaDe('Inventário'); }
function limparAuditoriaCarrinho() { limpezaDiariaDe('Auditoria de Carrinho'); }


function limpezaDiariaDe(nome) {
  const planilha = SpreadsheetApp.openById(LIMP_PLANILHA_ID);
  const abaFalt = limpAbaPorGid(planilha, LIMP_FALTANTE_GID);
  const ultFalt = abaFalt.getLastRow();
  if (ultFalt < 2) throw new Error('A aba Faltante Aduana está vazia. Nada foi apagado, por segurança.');
  const faltantes = new Set(abaFalt.getRange(2, 1, ultFalt - 1, 1).getDisplayValues()
    .map(l => String(l[0]).trim()).filter(Boolean));
  const cfg = LIMP_ABAS.find(c => c.nome === nome);
  limparAba(limpAbaPorGid(planilha, cfg.gid), cfg, faltantes);
}


function limparAba(aba, cfg, faltantes) {
  const ultima = aba.getLastRow();
  if (ultima < 2) { console.log(cfg.nome + ': aba vazia'); return; }
  const nCol = aba.getLastColumn();
  const cab = aba.getRange(1, 1, 1, nCol).getDisplayValues()[0].map(c => String(c).trim());
  const iId = cab.indexOf(cfg.colId);
  const iImp = cab.indexOf(cfg.colImport);
  if (iId === -1 || iImp === -1) throw new Error('Colunas "' + cfg.colId + '" e "' + cfg.colImport + '" precisam existir. Cabeçalhos: ' + cab.join(' | '));


  // As linhas entram em ordem de importação: as antigas ficam no topo.
  const limite = new Date(Date.now() - LIMP_HORAS_MANTER * 3600 * 1000);
  const importacoes = aba.getRange(2, iImp + 1, ultima - 1, 1).getValues().map(l => limpData(l[0]));
  let fimAntigas = 0; // quantidade de linhas antigas no topo
  while (fimAntigas < importacoes.length && importacoes[fimAntigas] && importacoes[fimAntigas] < limite) fimAntigas++;
  if (fimAntigas === 0) { console.log(cfg.nome + ': nenhuma linha com mais de ' + LIMP_HORAS_MANTER + 'h, nada a limpar'); return; }


  // Das linhas antigas, fica só quem está na Faltante Aduana; as recentes não são tocadas
  const antigas = aba.getRange(2, 1, fimAntigas, nCol).getValues();
  const manter = antigas.filter(l => faltantes.has(String(l[iId]).trim()));
  const apagar = fimAntigas - manter.length;


  if (manter.length) aba.getRange(2, 1, manter.length, nCol).setValues(manter);
  if (apagar > 0) aba.deleteRows(2 + manter.length, apagar);


  console.log(cfg.nome + ': ' + fimAntigas + ' linhas com mais de ' + LIMP_HORAS_MANTER + 'h conferidas, ' +
    manter.length + ' mantidas (pacotes da Faltante Aduana), ' + apagar + ' apagadas. ' + (ultima - 1 - apagar) + ' linhas na aba agora.');
}


// Aceita data do Google ou texto "dd/mm/aaaa" (com ou sem hora)
function limpData(v) {
  if (v instanceof Date) return v;
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
}


function limpAbaPorGid(planilha, gid) {
  const aba = planilha.getSheets().find(s => s.getSheetId() === gid);
  if (!aba) throw new Error('Aba com gid=' + gid + ' não encontrada em "' + planilha.getName() + '".');
  return aba;
}



// =====================================================================
//  AVISO AO APP (v7) - avisa o painel Faltante Aduana que entrou dado novo
//  Propriedades do script (Configurações do projeto > Propriedades do script):
//    APP_URL ............ https://gestao-qualidade-bay.vercel.app   (mais de um: separe por vírgula)
//    FALTANTES_SEGREDO .. o mesmo valor usado no script da Base SSP53 e no Vercel
//  O aviso é feito FORA da trava, no fim de cada atualização, para não atrasar as outras.
// =====================================================================
let PAINEL_ORIGENS = [];

// Marca que entrou dado novo (chamada dentro das atualizações)
function painelMarcar(origem) {
  if (PAINEL_ORIGENS.indexOf(origem) === -1) PAINEL_ORIGENS.push(origem);
}

// Se alguma atualização marcou dado novo, avisa o app (uma chamada só)
function painelAvisarPendente() {
  if (!PAINEL_ORIGENS.length) return;
  const origem = 'Projeto_Faltante_Aduana: ' + PAINEL_ORIGENS.join(', ');
  PAINEL_ORIGENS = [];
  painelAvisarApp(origem);
}

function painelAvisarApp(origem) {
  const props = PropertiesService.getScriptProperties();
  const urls = String(props.getProperty('APP_URL') || '').split(',').map(u => u.trim().replace(/\/+$/, '')).filter(String);
  const segredo = props.getProperty('FALTANTES_SEGREDO');
  if (!urls.length || !segredo) { console.log('Aviso ao app: falta APP_URL ou FALTANTES_SEGREDO nas propriedades do script.'); return; }
  const headers = { 'X-Faltantes-Segredo': segredo };
  const bypass = props.getProperty('VERCEL_BYPASS');
  if (bypass) headers['x-vercel-protection-bypass'] = bypass;
  for (const url of urls) {
    try {
      const r = UrlFetchApp.fetch(url + '/api/faltantes?origem=' + encodeURIComponent(origem || ''),
        { method: 'post', headers: headers, payload: '', muteHttpExceptions: true, followRedirects: false });
      const txt = r.getContentText().slice(0, 300);
      if (r.getResponseCode() === 200) console.log('Aviso ao app (' + url + '): ' + txt);
      else console.error('Aviso ao app (' + url + ') respondeu ' + r.getResponseCode() + ': ' + txt);
    } catch (e) {
      console.error('Aviso ao app (' + url + ') falhou: ' + e.message); // o aviso nunca atrapalha a atualização da planilha
    }
  }
}

// Rode para testar: no registro de execução deve aparecer  Aviso ao app (...): {"r":{"geradoEm":...
function testarAvisoApp() {
  painelAvisarApp('teste (Projeto_Faltante_Aduana)');
}
