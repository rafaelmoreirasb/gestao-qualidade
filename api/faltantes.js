/* ==========================================================
   api/faltantes.js — função do Vercel da aba "Faltante Aduana"
   A tela (faltantes.html) manda POST { fn, args } com o token de login do Supabase.
   Só responde para quem está logado com a parte liberada (Permissões): Administrador, ou conta com
   "Faltantes" e/ou "Responsáveis por ilha" em Ver (só consulta) ou Editar (consulta e salva).

   Planilhas: "Projeto_Faltante_Aduana" (dados do BigQuery) e "Base SSP53" (inventário, direcionamento e as abas do app).
   A lógica fica em api/_lib/nucleo.js.

   Variáveis de ambiente (Vercel > Settings > Environment Variables):
     GOOGLE_SA_JSON             conteúdo do arquivo JSON da conta de serviço do Google
     PLANILHA_ID                ID da planilha "Base SSP53"
     SUPABASE_URL               mesmo endereço que está em js/supabase.js
     SUPABASE_SERVICE_ROLE      chave secreta do Supabase (Project Settings > API Keys > secret)
     FALTANTES_SEGREDO          senha combinada com o script da planilha Projeto_Faltante_Aduana: quando ela recebe dados
                                novos, o script chama esta função com o cabeçalho X-Faltantes-Segredo e o app recalcula
                                os dias recentes
     FALTANTES_PLANILHA_DADOS   (opcional) outro ID para a planilha de dados; sem ela, vale a Projeto_Faltante_Aduana
   ========================================================== */
process.env.TZ = 'America/Sao_Paulo'; // as datas da planilha são horário de Brasília

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { criarNucleo } = require('./_lib/nucleo');
const { planilhaGoogle } = require('./_lib/sheets');
const { supabaseServidor } = require('./_lib/supabase');

const PLANILHA_DADOS = process.env.FALTANTES_PLANILHA_DADOS || '1EBVBzbLFPNnAQoyxMQyCxRBpPWbsKIU-QF9Y5bvFlZc'; // Projeto_Faltante_Aduana

/** Confere a senha do aviso da planilha sem vazar o tamanho/posição do erro (comparação em tempo constante). */
function segredoConfere(recebido) {
  const certo = process.env.FALTANTES_SEGREDO || '';
  if (certo.length < 16 || !recebido) return false;
  const a = crypto.createHash('sha256').update(String(recebido)).digest();
  const b = crypto.createHash('sha256').update(certo).digest();
  return crypto.timingSafeEqual(a, b);
}

// Permissões: o Administrador marca, para cada conta, "faltantes" e "responsaveis" em Ver ou Editar (pel_perfis.abas)
const PAPEIS_COM_ABAS = ['usuario', 'analista', 'gestao'];
function nivelDe(usuario, parte) {
  if (usuario.papel === 'admin') return 'editar';
  if (!PAPEIS_COM_ABAS.includes(usuario.papel)) return null;
  const n = usuario.abas && usuario.abas[parte];
  return n === 'editar' || n === 'ver' ? n : null;
}
// Funções que a tela pode chamar, a parte que cada uma usa e se ela grava.
// 'qualquer' = basta ter Faltantes OU Responsáveis (só leitura).
const FUNCOES = {
  painelCarga: { parte: 'faltantes' },
  painelVariosDias: { parte: 'faltantes' },
  painelResumoPeriodo: { parte: 'faltantes' },
  painelSalvarClassificacao: { parte: 'faltantes', grava: true },
  painelSalvarClassificacaoLote: { parte: 'faltantes', grava: true },
  painelRespTodos: { parte: 'qualquer' },
  painelVersao: { parte: 'qualquer' },
  painelSalvarResponsavel: { parte: 'responsaveis', grava: true },
};

const LOGINS = new Map(); // token (resumo) -> { usuario, ate }: login conferido 1 vez a cada 2 min por servidor "quente"
async function usuarioLogado(sb, token) {
  const k = crypto.createHash('sha256').update(token).digest('base64');
  const g = LOGINS.get(k);
  if (g && g.ate > Date.now()) return g.usuario;
  const usuario = await sb.usuarioDoToken(token);
  if (usuario) { LOGINS.set(k, { usuario, ate: Date.now() + 120000 }); if (LOGINS.size > 200) LOGINS.delete(LOGINS.keys().next().value); }
  return usuario;
}

let regrasTexto = null;
function regras() {
  if (regrasTexto == null) regrasTexto = fs.readFileSync(path.join(__dirname, '..', 'js', 'faltantes-regras.js'), 'utf8');
  return regrasTexto;
}
const novoNucleo = (sb, usuario) => criarNucleo({
  planilha: planilhaGoogle({ id: process.env.PLANILHA_ID, sa: process.env.GOOGLE_SA_JSON }),
  dadosPlanilha: planilhaGoogle({ id: PLANILHA_DADOS, sa: process.env.GOOGLE_SA_JSON }),
  cache: sb.cache, fotos: sb.fotos, regras: regras(), usuario,
});

module.exports = async function handler(req, res) {
  const responder = (status, corpo) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(corpo)); };
  try {
    if (req.method !== 'POST') return responder(405, { erro: 'Use POST.' });
    const faltando = ['GOOGLE_SA_JSON', 'PLANILHA_ID', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE'].filter((k) => !process.env[k]);
    if (faltando.length) return responder(500, { erro: 'Falta configurar no Vercel: ' + faltando.join(', ') + '.' });

    const sb = supabaseServidor({ url: process.env.SUPABASE_URL, chaveServico: process.env.SUPABASE_SERVICE_ROLE });

    // Aviso da planilha (script da Projeto_Faltante_Aduana): só pode pedir o recálculo dos dias recentes, nada mais.
    const segredo = req.headers['x-faltantes-segredo'];
    if (segredo !== undefined) {
      if (!segredoConfere(segredo)) return responder(401, { erro: 'Senha do aviso não confere (FALTANTES_SEGREDO no Vercel e no Apps Script).' });
      const origem = String((req.query && req.query.origem) || '').slice(0, 80);
      return responder(200, { r: await novoNucleo(sb, 'planilha (aviso automático)').prepararRecentes(origem) });
    }

    const usuario = await usuarioLogado(sb, String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    if (!usuario) return responder(401, { erro: 'O servidor não aceitou o seu login (sessão vencida). Clique em Sair e entre de novo.' });
    const nF = nivelDe(usuario, 'faltantes'), nR = nivelDe(usuario, 'responsaveis');
    if (!nF && !nR) return responder(403, { erro: 'Sua conta não tem acesso à aba Faltante Aduana.' });

    let corpo = req.body;
    if (typeof corpo === 'string') corpo = JSON.parse(corpo || '{}');
    if (!corpo || typeof corpo !== 'object') {
      const pedacos = []; for await (const p of req) pedacos.push(p);
      corpo = JSON.parse(Buffer.concat(pedacos).toString('utf8') || '{}');
    }
    const fn = String(corpo.fn || '');
    const cfg = Object.prototype.hasOwnProperty.call(FUNCOES, fn) ? FUNCOES[fn] : null;
    if (!cfg) return responder(400, { erro: 'Função desconhecida: ' + fn });
    const nivel = cfg.parte === 'qualquer' ? (nF || nR) : cfg.parte === 'responsaveis' ? nR : nF;
    const nomeParte = cfg.parte === 'responsaveis' ? 'Responsáveis por ilha' : 'Faltantes';
    if (!nivel) return responder(403, { erro: 'Sua conta não tem acesso a ' + nomeParte + '.' });
    if (cfg.grava && nivel !== 'editar') return responder(403, { erro: 'Sua conta só pode ver ' + nomeParte + ' (não pode salvar).' });

    const r = await novoNucleo(sb, usuario.email)[fn](...(Array.isArray(corpo.args) ? corpo.args : []));
    return responder(200, { r });
  } catch (e) {
    console.error(e);
    return responder(500, { erro: e && e.message ? e.message : String(e) });
  }
};
