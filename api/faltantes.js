/* ==========================================================
   api/faltantes.js — função do Vercel da aba "Faltante Aduana"
   A tela (faltantes.html) manda POST { fn, args } com o token de login do Supabase.
   Só responde para quem está logado com a aba liberada: Administrador, ou conta com a aba
   Faltante Aduana em Ver (só consulta) ou Editar (consulta e salva) — Fase 11, sql/017.
   Os dados continuam na planilha do Google Sheets: esta função só lê e grava lá.

   Variáveis de ambiente (Vercel > Settings > Environment Variables):
     GOOGLE_SA_JSON         conteúdo do arquivo JSON da conta de serviço do Google
     PLANILHA_ID            ID da planilha "Base SSP53"
     SUPABASE_URL           mesmo endereço que está em js/supabase.js
     SUPABASE_SERVICE_ROLE  chave secreta do Supabase (Project Settings > API Keys > secret)
     FALTANTES_SEGREDO      senha combinada com o Apps Script da Base SSP53: quando a planilha recebe dados novos,
                            o script chama esta função com o cabeçalho X-Faltantes-Segredo e o app recalcula os dias recentes
   ========================================================== */
process.env.TZ = 'America/Sao_Paulo'; // as datas da planilha são horário de Brasília

const fs = require('fs');
const path = require('path');
const { criarNucleo } = require('./_lib/nucleo');
const { planilhaGoogle } = require('./_lib/sheets');
const { supabaseServidor } = require('./_lib/supabase');
const crypto = require('crypto');

/** Confere a senha do Apps Script sem vazar o tamanho/posição do erro (comparação em tempo constante). */
function segredoConfere(recebido) {
  const certo = process.env.FALTANTES_SEGREDO || '';
  if (certo.length < 16 || !recebido) return false;
  const a = crypto.createHash('sha256').update(String(recebido)).digest();
  const b = crypto.createHash('sha256').update(certo).digest();
  return crypto.timingSafeEqual(a, b);
}

// Fase 11: o Administrador marca, para cada conta, a aba em Ver ou Editar (pel_perfis.abas)
const PAPEIS_COM_ABAS = ['usuario', 'analista', 'gestao'];
const FUNCOES_QUE_GRAVAM = ['painelSalvarClassificacao', 'painelSalvarClassificacaoLote', 'painelSalvarResponsavel', 'painelPreencherResumo', 'painelCriarAbaRegras'];
// Desde 25/11/2026: duas permissões — "faltantes" (sub-aba Faltantes) e "responsaveis" (sub-aba Responsáveis por ilha)
function nivelFaltantes(usuario, parte) {
  if (usuario.papel === 'admin') return 'editar';
  if (!PAPEIS_COM_ABAS.includes(usuario.papel)) return null;
  const n = usuario.abas && usuario.abas[parte || 'faltantes'];
  return n === 'editar' || n === 'ver' ? n : null;
}
// Qual parte cada função usa. painelVersao e painelResponsaveis (só leitura) valem para qualquer uma das duas.
const PARTE_DA_FUNCAO = { painelSalvarResponsavel: 'responsaveis', painelVersao: 'qualquer', painelResponsaveis: 'qualquer', painelRespTodos: 'qualquer' };
const FUNCOES = ['painelListarDias', 'painelVersao', 'painelDadosDoDia', 'painelSalvarClassificacao', 'painelSalvarClassificacaoLote', 'painelResumoPeriodo',
  'painelResponsaveis', 'painelSalvarResponsavel', 'painelPreencherResumo', 'painelCriarAbaRegras',
  'painelArquivoInfo', 'painelArquivoDias', 'painelFotoArquivo', 'painelCarga', 'painelVariosDias', 'painelRespTodos'];
// Planilha de dados nova (07/12/2026): "Projeto_Faltante_Aduana" (Aduana, Conteinerização, Carrinho, Problem Solving).
// Para voltar a ler tudo da Base SSP53, crie no Vercel a variável FALTANTES_PLANILHA_DADOS com o valor: nao
const PLANILHA_DADOS = process.env.FALTANTES_PLANILHA_DADOS || '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc';
const planilhaDados = () => (/^nao$/i.test(PLANILHA_DADOS) ? null : planilhaGoogle({ id: PLANILHA_DADOS, sa: process.env.GOOGLE_SA_JSON }));
// Recuperar dias arquivados (FOTO DO DIA, 25/11/2026): só o Administrador
const SO_ADMIN = ['painelArquivoInfo', 'painelArquivoDias', 'painelFotoArquivo'];
/** "https://docs.google.com/spreadsheets/d/<ID>/edit…" ou o próprio ID → ID. */
function idPlanilha(x) {
  const t = String(x || '').trim(), m = t.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  const id = m ? m[1] : t;
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error('Link de planilha inválido: ' + t.slice(0, 80));
  return id;
}

const LOGINS = new Map(); // token (resumo) -> { usuario, ate }
let regrasTexto = null;
function regras() {
  if (regrasTexto == null) regrasTexto = fs.readFileSync(path.join(__dirname, '..', 'js', 'faltantes-regras.js'), 'utf8');
  return regrasTexto;
}

module.exports = async function handler(req, res) {
  const responder = (status, corpo) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(corpo)); };
  try {
    if (req.method !== 'POST') return responder(405, { erro: 'Use POST.' });
    const faltando = ['GOOGLE_SA_JSON', 'PLANILHA_ID', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE'].filter((k) => !process.env[k]);
    if (faltando.length) return responder(500, { erro: 'Falta configurar no Vercel: ' + faltando.join(', ') + '.' });

    const sb = supabaseServidor({ url: process.env.SUPABASE_URL, chaveServico: process.env.SUPABASE_SERVICE_ROLE });

    // Aviso da planilha (Apps Script): só pode pedir o recálculo dos dias recentes, nada mais.
    const segredo = req.headers['x-faltantes-segredo'];
    if (segredo !== undefined) {
      if (!segredoConfere(segredo)) return responder(401, { erro: 'Senha do aviso não confere (FALTANTES_SEGREDO no Vercel e no Apps Script).' });
      const nucleo = criarNucleo({
        planilha: planilhaGoogle({ id: process.env.PLANILHA_ID, sa: process.env.GOOGLE_SA_JSON }),
        cache: sb.cache, fotos: sb.fotos, dadosPlanilha: planilhaDados(), regras: regras(), usuario: 'planilha (aviso automático)',
      });
      const origem = String((req.query && req.query.origem) || '').slice(0, 40);
      return responder(200, { r: await nucleo.prepararRecentes(origem) });
    }

    const tokenUsuario = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    // (07/12) login conferido uma vez a cada 2 min por servidor "quente" (antes: 2 consultas ao Supabase a cada clique)
    const crypto2 = require('crypto');
    const kTok = crypto2.createHash('sha256').update(tokenUsuario).digest('base64');
    let usuario = null;
    const guardado = LOGINS.get(kTok);
    if (guardado && guardado.ate > Date.now()) usuario = guardado.usuario;
    else {
      usuario = await sb.usuarioDoToken(tokenUsuario);
      if (usuario) { LOGINS.set(kTok, { usuario, ate: Date.now() + 120000 }); if (LOGINS.size > 200) LOGINS.delete(LOGINS.keys().next().value); }
    }
    if (!usuario) return responder(401, { erro: 'Entre no app de novo (sessão expirada).' });
    const nF = nivelFaltantes(usuario, 'faltantes'), nR = nivelFaltantes(usuario, 'responsaveis');
    if (!nF && !nR) return responder(403, { erro: 'Sua conta não tem acesso à aba Faltante Aduana.' });

    let corpo = req.body;
    if (typeof corpo === 'string') corpo = JSON.parse(corpo || '{}');
    if (!corpo || typeof corpo !== 'object') {
      const pedacos = []; for await (const p of req) pedacos.push(p);
      corpo = JSON.parse(Buffer.concat(pedacos).toString('utf8') || '{}');
    }
    const fn = String(corpo.fn || '');
    if (!FUNCOES.includes(fn)) return responder(400, { erro: 'Função desconhecida: ' + fn });
    const parte = PARTE_DA_FUNCAO[fn] || 'faltantes';
    const nivel = parte === 'qualquer' ? (nF || nR) : parte === 'responsaveis' ? nR : nF;
    const nomeParte = parte === 'responsaveis' ? 'Responsáveis por ilha' : 'Faltantes';
    if (!nivel) return responder(403, { erro: 'Sua conta não tem acesso a ' + nomeParte + '.' });
    if (FUNCOES_QUE_GRAVAM.includes(fn) && nivel !== 'editar') return responder(403, { erro: 'Sua conta só pode ver ' + nomeParte + ' (não pode salvar).' });
    if (SO_ADMIN.includes(fn) && usuario.papel !== 'admin') return responder(403, { erro: 'Só o Administrador recupera dias arquivados.' });
    const args = Array.isArray(corpo.args) ? corpo.args : [];
    if (fn === 'painelArquivoInfo') {
      const sa = JSON.parse(process.env.GOOGLE_SA_JSON);
      return responder(200, { r: { emailServico: sa.client_email } });
    }
    // planilhas de arquivo (Drive › Faltantes – Arquivo) lidas JUNTO com a Base SSP53
    // (vários links podem ir no mesmo campo, separados por espaço, vírgula ou linha; campo vazio = só a Base SSP53)
    let extras = null;
    const recuperar = fn === 'painelArquivoDias' || fn === 'painelFotoArquivo';
    if (recuperar) {
      const [linkFalt, linkHist] = fn === 'painelArquivoDias' ? args : args.slice(1);
      const varias = (t) => String(t || '').split(/[\s,;]+/).filter(Boolean).map((x) => planilhaGoogle({ id: idPlanilha(x), sa: process.env.GOOGLE_SA_JSON }));
      const pf = varias(linkFalt), ph = varias(linkHist);
      extras = {};
      if (pf.length) Object.assign(extras, { aduana: pf, carrinho: pf, ps: pf });
      if (ph.length) extras.historico = ph;
    }

    const nucleo = criarNucleo({
      planilha: planilhaGoogle({ id: process.env.PLANILHA_ID, sa: process.env.GOOGLE_SA_JSON }),
      cache: sb.cache, fotos: sb.fotos, extras, dadosPlanilha: planilhaDados(), modoAntigo: recuperar, regras: regras(), usuario: usuario.email,
    });
    const r = await nucleo[fn](...args);
    return responder(200, { r });
  } catch (e) {
    console.error(e);
    return responder(500, { erro: e && e.message ? e.message : String(e) });
  }
};
