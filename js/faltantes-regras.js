/**
 * REGRAS DE CLASSIFICAÇÃO — Painel de Faltantes SSP53
 *
 * Como as regras se dividem:
 *   • Aba "Regras" da planilha (o Rafael edita sozinho): Ordem, Código, Ligada (Sim/Não), Pergunta, Resultado,
 *     Observação, Abas usadas. Muda a ordem, liga/desliga e o texto do resultado sem mexer aqui.
 *   • ESTE arquivo: só O QUE CADA REGRA VERIFICA (objeto LOGICA, uma função por Código).
 *   • Texto em português de cada regra: regras/REGRAS.md (fonte da verdade).
 *
 * Cada pacote (p) tem:
 *   p.id                 Shipment ID
 *   p.dia                dia analisado, "dd/mm/aaaa"
 *   p.aduana             linha da aba Aduana que marcou o faltante (campos pelo nome da coluna)
 *   p.temSorting         true se o pacote teve bipe no Histórico (sorting) no dia analisado
 *   p.inicio / p.fim     começo e fim da janela (Date): 1º bipe do Histórico no dia até 48 h depois
 *   p.janelaFechada      true se as 48 h já passaram (não entra mais nada)
 *   p.eventos            linha do tempo, em ordem de horário. Cada evento:
 *        { quando: Date, fonte: 'historico'|'carrinho'|'aduana'|'ps'|'inventario'|'torre'|'direcionamento',
 *          texto: 'resumo legível', dados: { 'Nome da coluna': 'valor', ... } }
 *
 * Funções de ajuda (A.xxx) para escrever as regras: ver o objeto A abaixo.
 */
(function () {
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const A = {
    norm,
    /** Todos os eventos de uma aba (fonte). */
    eventosDe: (p, fonte) => p.eventos.filter((e) => e.fonte === fonte),
    /** Próximo evento depois de outro (opcionalmente só de uma fonte). */
    depois: (p, ev, fonte) => p.eventos.find((e) => e.quando > ev.quando && (!fonte || e.fonte === fonte)) || null,
    /** O bipe de sorting que abriu a linha do tempo (ou null). */
    primeiroSorting: (p) => p.ancora || null,
    /** Próximo bipe depois do sorting inicial, ignorando outros bipes do próprio Histórico se pularHistorico. */
    proximoBipe: (p, pularHistorico) => {
      const ini = p.ancora; if (!ini) return null;
      return p.eventos.find((e) => e.quando >= ini.quando && e !== ini && (!pularHistorico || e.fonte !== 'historico')) || null;
    },
    /** Tem algum evento da aba com as colunas iguais ao filtro? Ex.: A.temNaAba(p, 'ps', { 'Problema': 'Pacote avariado' }) */
    temNaAba: (p, fonte, filtro) => p.eventos.some((e) => e.fonte === fonte &&
      Object.keys(filtro || {}).every((k) => norm(e.dados[k]) === norm(filtro[k]))),
    /** Rota em que o pacote deu faltante na Aduana (ex.: "A1_AM1"). */
    rotaFaltante: (p) => String((p.aduana && p.aduana['ID da rota']) || '').trim(),
    /** Eventos da Torre Aduana com o Estado aduana pedido ("faltante", "a mais"). */
    torre: (p, estado) => p.eventos.filter((e) => e.fonte === 'torre' && norm(e.dados['Estado aduana']) === norm(estado)),
    /** Rota da Torre: Gaiola (rota otim,) ou, se vazia, a parte antes do "|" da coluna Rota. */
    rotaTorre: (e) => String(e.dados['Gaiola (rota otim,)'] || String(e.dados['Rota'] || '').split('|')[0]).trim(),
    /** O registro "Faltante" da Aduana que abriu o caso (o do dia analisado; se não achar, o primeiro). */
    faltante: (p) => { const f = p.eventos.filter((e) => e.fonte === 'aduana' && norm(e.dados['Estado']) === 'faltante');
      return f.find((e) => e.quando instanceof Date && dataCurta(e.quando) === p.dia) || f[0] || null; },
    /** Auditorias de Carrinho feitas ANTES do faltante na Aduana (30/12/2026: as de depois, como as do dia seguinte, não contam). */
    carrinhoAntes: (p) => { const f = A.faltante(p); return p.eventos.filter((e) => e.fonte === 'carrinho' && (!f || e.quando <= f.quando)); },
    /** Auditoria de Carrinho: registro "A mais" (o pacote foi achado no carrinho de outra vaga), antes do faltante. */
    carrinhoAMais: (p) => A.carrinhoAntes(p).find((e) => norm(e.dados['Estado']) === 'a mais') || null,
  };

  function dataCurta(d) { return d instanceof Date ? dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear() : ''; }
  function dois(n) { return String(n).padStart(2, '0'); }
  const horaCurta = (d) => (d instanceof Date ? dois(d.getHours()) + ':' + dois(d.getMinutes()) : '');

  const ERRO_AUDITORIA = 'Erro de Conteinerização + Erro de Auditoria de Carrinho';
  /** R01 e R07 ganham o complemento quando o carrinho deu "A mais" (17/11). */
  const comAuditoria = (p, detalhe) => {
    if (!detalhe) return detalhe;
    const c = A.carrinhoAMais(p);
    if (!c) return detalhe;
    return { resultado: ERRO_AUDITORIA, detalhe: String(detalhe).replace(/ · carrinho: [^·]*$/, '') + ' · carrinho: A mais na vaga ' + (c.dados['Gaiola'] || '?') + ' (faltou na Aduana na ' + (A.rotaFaltante(p) || '?') + ')' };
  };

  /*
   * LÓGICA DE CADA REGRA (pelo Código da aba Regras). Devolve:
   *   false/null  → a regra não vale, passa para a próxima;
   *   true        → vale (resultado = coluna Resultado da aba);
   *   'texto'     → vale, e o texto aparece como detalhe embaixo do resultado;
   *   { resultado, detalhe } → vale e troca o resultado (ex.: R02 mostra o STATUS do Direcionamento).
   * Todas exigem bipe no Histórico (sorting) no dia. Explicação de cada uma: regras/REGRAS.md.
   */
  const LOGICA = {
    // R01 — Torre: A MAIS em outra rota → Erro de Conteinerização
    'R01': (p) => {
      if (!p.temSorting) return false;
      const rf = norm(A.rotaFaltante(p));
      const e = A.torre(p, 'a mais').find((x) => A.rotaTorre(x) && norm(A.rotaTorre(x)) !== rf);
      return comAuditoria(p, e ? 'A mais na Torre na rota ' + A.rotaTorre(e) + ' (faltou na ' + (A.rotaFaltante(p) || '?') + ')' : false);
    },
    // R02 — bipado no Direcionamento Manual → resultado = coluna 3 (STATUS) do Direcionamento
    'R02': (p) => {
      if (!p.temSorting) return false;
      const e = A.eventosDe(p, 'direcionamento')[0];
      if (!e) return false;
      const st = String(e.dados['STATUS'] || '').trim();
      return { resultado: st || 'Direcionamento manual (STATUS em branco)', detalhe: 'Direcionamento manual · ' + (e.texto || '') };
    },
    // R04 (10/12/2026) — bipado no sorting, auditoria de carrinho opcional, Faltante na Aduana e DEPOIS (dentro das 48 h)
    //       Problem Solving com Problema = Pacote avariado e Resolução = Não reparado → Produto Avariado. Não usa mais a Torre.
    'R04': (p) => {
      if (!p.temSorting) return false;
      const f = A.eventosDe(p, 'aduana').find((x) => norm(x.dados['Estado']) === 'faltante');
      if (!f) return false;
      const e = p.eventos.find((x) => x.fonte === 'ps' && x.quando >= f.quando && norm(x.dados['Problema']).includes('avaria') &&
        norm(x.dados['Resolução']).includes('nao reparado'));
      return e ? 'Problem Solving: ' + e.dados['Problema'] + ' · ' + e.dados['Resolução'] : false;
    },
    // R05 — carrinho Pendente/Faltante/não auditado, Faltante na Aduana na rota de origem e A MAIS na Aduana em outra rota
    //       → Erro de Conteinerização (a R01 é o mesmo caso visto pela Torre). R03, R06 e R09 foram excluídas em 16/12/2026.
    'R05': (p) => {
      if (!p.temSorting) return false;
      const car = A.carrinhoAntes(p); // 30/12: só auditoria antes do faltante
      if (car.some((e) => !['pendente', 'faltante'].includes(norm(e.dados['Estado'])))) return false; // Correto / A mais no carrinho
      const rf = norm(A.rotaFaltante(p));
      const e = A.eventosDe(p, 'aduana').find((x) => norm(x.dados['Estado']) === 'a mais' &&
        String(x.dados['ID da rota'] || '').trim() && norm(x.dados['ID da rota']) !== rf);
      if (!e) return false;
      const carTxt = car.length ? [...new Set(car.map((x) => x.dados['Estado']))].join('/') : 'não auditado';
      return 'A mais na Aduana na rota ' + e.dados['ID da rota'] + ' (faltou na ' + (A.rotaFaltante(p) || '?') + ') · carrinho: ' + carTxt;
    },
    // R07 — qualquer resultado na auditoria de carrinho, Faltante na Aduana e o PRÓXIMO registro é um bipe no Histórico
    //       → Erro de Conteinerização. "Próximo" ignora Torre e outros registros da Aduana (mesma conferência). (17/11)
    'R07': (p) => {
      if (!p.temSorting) return false;
      // 30/12: o "próximo registro" conta também o Para Despachar e o Problem Solving (o bipe de Inventário não conta:
      // só achou o pacote). Se o próximo for o Para Despachar, vale a R10 (ou a R12), não a R07.
      const todos = p.eventosTodos || p.eventos;
      const i = todos.findIndex((x) => x.fonte === 'aduana' && norm(x.dados['Estado']) === 'faltante');
      if (i < 0) return false;
      const prox = todos.slice(i + 1).find((e) => !['torre', 'aduana', 'bipinv', 'inventario', 'pokayoke', 'entrega'].includes(e.fonte));
      if (!prox || prox.fonte !== 'historico') return false;
      const car = A.carrinhoAntes(p);
      const carTxt = car.length ? [...new Set(car.map((x) => x.dados['Estado']))].join('/') : 'não auditado';
      const hora = prox.quando instanceof Date ? String(prox.quando.getHours()).padStart(2, '0') + ':' + String(prox.quando.getMinutes()).padStart(2, '0') : '';
      return comAuditoria(p, 'Bipado no Histórico' + (hora ? ' às ' + hora : '') + (prox.dados['Processo'] ? ' (' + prox.dados['Processo'] + ')' : '') +
        ' logo depois do faltante na Aduana · carrinho: ' + carTxt);
    },
    // R08 — "A mais" na Auditoria de Carrinho (achado no carrinho de outra vaga) e Faltante na Aduana (sem cair numa regra antes)
    //       → Erro de Conteinerização + Erro de Auditoria de Carrinho. (17/11)
    'R08': (p) => {
      if (!p.temSorting) return false;
      const c = A.carrinhoAMais(p);
      return c ? 'Carrinho: A mais na vaga ' + (c.dados['Gaiola'] || '?') + ' · Faltante na Aduana na ' + (A.rotaFaltante(p) || '?') : false;
    },
    // R10 (15/12/2026) — Faltante na Aduana no dia analisado e o PRÓXIMO registro da linha do tempo é "Para Despachar"
    //       → Erro de Conteinerização. "Próximo" ignora outros registros da própria Aduana (mesma conferência).
    'R10': (p) => {
      const todos = p.eventosTodos || p.eventos;
      const i = todos.findIndex((x) => x.fonte === 'aduana' && norm(x.dados['Estado']) === 'faltante' && dataCurta(x.quando) === p.dia);
      if (i < 0) return false;
      const prox = todos.slice(i + 1).find((e) => e.fonte !== 'aduana' && e.fonte !== 'torre');
      if (!prox || prox.fonte !== 'despachar') return false;
      return 'Para Despachar às ' + horaCurta(prox.quando) + (prox.dados['Rep'] ? ' (' + prox.dados['Rep'] + ')' : '') + ' logo depois do faltante na Aduana às ' + horaCurta(todos[i].quando);
    },
    // R11 (15/12/2026) — Faltante na Aduana no dia e o PRÓXIMO registro é a Entrega (aba Faltante Aduana) numa rota
    //       DIFERENTE da rota do faltante (ID_rota × ID_rota_entrega) → Entregue Rota Diferente.
    'R11': (p) => {
      const todos = p.eventosTodos || p.eventos;
      const i = todos.findIndex((x) => x.fonte === 'aduana' && norm(x.dados['Estado']) === 'faltante' && dataCurta(x.quando) === p.dia);
      if (i < 0) return false;
      const prox = todos.slice(i + 1).find((e) => e.fonte !== 'aduana' && e.fonte !== 'torre');
      if (!prox || prox.fonte !== 'entrega') return false;
      const rf = String(todos[i].dados['Rota (ID)'] || '').trim(), re = String(prox.dados['Rota de entrega'] || '').trim();
      if (!rf || !re || rf === re) return false;
      return 'Faltante na rota ' + rf + '; entregue na rota ' + re + ' às ' + horaCurta(prox.quando);
    },
    // R12 (21/12/2026) — Faltante na Aduana no dia; o PRÓXIMO registro é bipe no Inventário (Base Inventário ou Inventário-bipagem)
    //       ou no Problem Solving; e DEPOIS disso aparece Para Despachar → Erro de Conteinerização.
    'R12': (p) => {
      const todos = p.eventosTodos || p.eventos;
      const i = todos.findIndex((x) => x.fonte === 'aduana' && norm(x.dados['Estado']) === 'faltante' && dataCurta(x.quando) === p.dia);
      if (i < 0) return false;
      const j = todos.findIndex((e, k) => k > i && e.fonte !== 'aduana' && e.fonte !== 'torre');
      if (j < 0 || !['inventario', 'bipinv', 'ps'].includes(todos[j].fonte)) return false;
      const d = todos.slice(j + 1).find((e) => e.fonte === 'despachar');
      if (!d) return false;
      const nome = { inventario: 'Inventário', bipinv: 'Inventário', ps: 'Problem Solving' }[todos[j].fonte];
      return 'Faltante na Aduana às ' + horaCurta(todos[i].quando) + ' → ' + nome + ' às ' + horaCurta(todos[j].quando) + ' → Para Despachar às ' + horaCurta(d.quando);
    },
    // R13 (21/12/2026) — Faltante na Aduana no dia e o PRÓXIMO registro é a Entrega na MESMA rota do faltante → Erro de Aduana.
    'R13': (p) => {
      const todos = p.eventosTodos || p.eventos;
      const i = todos.findIndex((x) => x.fonte === 'aduana' && norm(x.dados['Estado']) === 'faltante' && dataCurta(x.quando) === p.dia);
      if (i < 0) return false;
      const prox = todos.slice(i + 1).find((e) => e.fonte !== 'aduana' && e.fonte !== 'torre');
      if (!prox || prox.fonte !== 'entrega') return false;
      const rf = String(todos[i].dados['Rota (ID)'] || '').trim(), re = String(prox.dados['Rota de entrega'] || '').trim();
      if (!rf || !re || rf !== re) return false;
      return 'Faltante e entrega na mesma rota ' + rf + ' (entregue às ' + horaCurta(prox.quando) + ')';
    },
  };

  /* Regras iniciais, usadas enquanto a aba "Regras" não existe ou está vazia (mesmos campos da aba).
     Mesma lista de REGRAS_INICIAIS em Painel.gs (que grava na aba). */
  const PADRAO = [
    { ordem: 1, codigo: 'R01', ligada: true, resultado: 'Erro de Conteinerização', pergunta: 'Bipado no Histórico e encontrado na Torre A MAIS em outra rota?', observacao: '', abas: 'Histórico, Torre Aduana, Aduana' },
    { ordem: 2, codigo: 'R02', ligada: true, resultado: '(coluna STATUS do Direcionamento Manual)', pergunta: 'Bipado no Histórico e bipado no Direcionamento Manual (qualquer resultado na auditoria de carrinho, torre ou aduana)?', observacao: 'O resultado mostrado é o STATUS do Direcionamento', abas: 'Histórico, Direcionamento Manual' },
    { ordem: 4, codigo: 'R04', ligada: true, resultado: 'Produto Avariado', pergunta: 'Bipado no Histórico, bipado ou não na auditoria de carrinho, Faltante na Aduana e depois Problem Solving: Pacote avariado / Não reparado?', observacao: 'O Problem Solving tem que vir depois do faltante na Aduana (dentro das 48 h)', abas: 'Histórico, Auditoria de Carrinho, Aduana, Problem Solving' },
    { ordem: 5, codigo: 'R05', ligada: true, resultado: 'Erro de Conteinerização', pergunta: 'Bipado no Histórico, Pendente/Faltante ou não bipado na auditoria de carrinho, Faltante na Aduana na rota de origem e A MAIS na Aduana em outra rota?', observacao: '', abas: 'Histórico, Auditoria de Carrinho, Aduana' },
    { ordem: 7, codigo: 'R07', ligada: true, resultado: 'Erro de Conteinerização', pergunta: 'Bipado no Histórico, bipado ou não na auditoria de carrinho, Faltante na Aduana e logo depois bipado no Histórico?', observacao: '"Logo depois" = o próximo registro depois do faltante (Torre e outros registros da Aduana não contam)', abas: 'Histórico, Auditoria de Carrinho, Aduana' },
    { ordem: 8, codigo: 'R08', ligada: true, resultado: 'Erro de Conteinerização + Erro de Auditoria de Carrinho', pergunta: 'Bipado no Histórico, A mais na Auditoria de Carrinho (achado em outra vaga) e Faltante na Aduana?', observacao: 'R01 e R07 também mostram este resultado quando o carrinho deu A mais', abas: 'Histórico, Auditoria de Carrinho, Aduana' },
    { ordem: 10, codigo: 'R10', ligada: true, resultado: 'Erro de Conteinerização', pergunta: 'Faltante na Aduana no dia e logo depois (próximo registro) aparece Para Despachar?', observacao: '"Logo depois" = o próximo registro depois do faltante (outros registros da Aduana não contam)', abas: 'Aduana, Para Despachar' },
    { ordem: 11, codigo: 'R11', ligada: true, resultado: 'Entregue Rota Diferente', pergunta: 'Faltante na Aduana no dia e logo depois (próximo registro) aparece a Entrega numa rota diferente da rota do faltante?', observacao: 'Compara ID_rota (Aduana) com ID_rota_entrega (aba Faltante Aduana)', abas: 'Aduana, Faltante Aduana' },
    { ordem: 12, codigo: 'R12', ligada: true, resultado: 'Erro de Conteinerização', pergunta: 'Faltante na Aduana no dia, logo depois (próximo registro) bipado no Inventário ou no Problem Solving e, depois, Para Despachar?', observacao: 'Inventário = Base Inventário ou Inventário (bipagem)', abas: 'Aduana, Inventário, Problem Solving, Para Despachar' },
    { ordem: 13, codigo: 'R13', ligada: true, resultado: 'Erro de Aduana', pergunta: 'Faltante na Aduana no dia e logo depois (próximo registro) a Entrega na mesma rota do faltante?', observacao: 'Compara ID_rota (Aduana) com ID_rota_entrega (aba Faltante Aduana)', abas: 'Aduana, Faltante Aduana' },
  ];

  /** Junta a aba Regras com a LOGICA: cada linha ganha temLogica.
      Regra que existe no código mas ainda não está na aba entra no fim (marcada novaForaDaAba) — para regra nova
      funcionar sem ninguém mexer na planilha. Para desligar, ponha a regra na aba com Ligada = Não. */
  function montar(regrasDaAba) {
    const daAba = Array.isArray(regrasDaAba) && regrasDaAba.length;
    const lista = daAba ? regrasDaAba.slice() : PADRAO;
    if (daAba) {
      const tem = new Set(lista.map((r) => String(r.codigo || '').toUpperCase()));
      PADRAO.filter((r) => !tem.has(r.codigo)).forEach((r) => lista.push(Object.assign({}, r, { novaForaDaAba: true })));
    }
    return lista.map((r) => Object.assign({}, r, { codigo: String(r.codigo || '').toUpperCase(), temLogica: typeof LOGICA[String(r.codigo || '').toUpperCase()] === 'function' }));
  }

  /** Abas que só aparecem na linha do tempo (Inventário-bipagem, Para Despachar, Poka Yoke, Entrega) e não mudam nenhuma regra (a R10 olha o Para Despachar). */
  const FORA_DAS_REGRAS = { bipinv: true, despachar: true, pokayoke: true, entrega: true, etiqueta: true, goleiro: true };
  /** Abas que nenhuma regra enxerga, nem a R10–R13 (28/12): Etiquetadora e Goleiro 2D. */
  const NUNCA_NAS_REGRAS = { etiqueta: true, goleiro: true };

  window.REGRAS = {
    versao: Object.keys(LOGICA).length ? Object.keys(LOGICA).length + ' com lógica no código' : 'aguardando regras novas',
    ajuda: A,
    montar,
    /** Devolve { resultado, codigo, regra, detalhe }. O que nenhuma regra cobrir: "Regra em aberto". */
    classificar(p, regras) {
      // As abas novas da linha do tempo (15/12) não entram nas regras: as regras veem o pacote como antes.
      // A R10 (Para Despachar) olha a linha do tempo inteira em p.eventosTodos.
      if (p.eventos.some((e) => FORA_DAS_REGRAS[e.fonte])) p = Object.assign({}, p, { eventosTodos: p.eventos.filter((e) => !NUNCA_NAS_REGRAS[e.fonte]), eventos: p.eventos.filter((e) => !FORA_DAS_REGRAS[e.fonte]) });
      for (const r of regras) {
        if (!r.ligada || !r.temLogica) continue;
        try {
          const v = LOGICA[r.codigo](p, A);
          if (!v) continue;
          const obj = typeof v === 'object' ? v : {};
          return { resultado: obj.resultado || r.resultado || r.codigo, codigo: r.codigo, regra: r.codigo + (r.pergunta ? ' · ' + r.pergunta : ''),
            detalhe: typeof v === 'string' ? v : (obj.detalhe || r.observacao || '') };
        } catch (e) {
          console.error('Regra ' + r.codigo + ' falhou no pacote ' + p.id, e);
        }
      }
      const ativas = regras.filter((r) => r.ligada && r.temLogica).length;
      return { resultado: 'Regra em aberto', codigo: '', regra: '', detalhe: ativas ? 'Nenhuma regra se aplicou.' : 'Nenhuma regra ligada ainda.' };
    },
  };
})();
