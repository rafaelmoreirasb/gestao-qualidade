# Faltante Aduana — contexto geral

Situação em 07/12/2026. Como a aba funciona hoje está no [`LEIAME.md`](../../LEIAME.md), seção "Aba Faltante Aduana".

Documentos desta pasta:
- [`REGRAS.md`](REGRAS.md) — as regras R01–R09, em português.
- [`rotina.md`](rotina.md) — a rotina diária.
- [`decisoes.md`](decisoes.md) — histórico das decisões.

## 1. Para que serve
Mostrar, para a reunião diária, cada pacote que deu **Faltante** na aduana: o que aconteceu com ele nas 48 h a partir do
sorting, qual regra explica o erro e quem era o responsável pela ilha. O que a regra não explica, o Rafael classifica à mão.
Meta: nenhum pacote em aberto. Depois de fechado, o dia não muda mais.

## 2. Caminho dos dados
1. **BigQuery** (meli-bi-data) → planilhas de consulta (Query_Aduana, Query_PS, Query_Inventário, Query_Auditoria de Carrinho)
   e a query do Labor (Conteinerização).
2. **Script da Projeto_Faltante_Aduana** (`apps-script/projeto-faltante-aduana/codigo-v7.gs`), a cada 5/15 min: copia para a
   planilha só o que importa (Aduana só Faltante/A mais) e, depois de 48 h, deixa só os pacotes faltantes. Quando entra dado
   novo, avisa o app.
3. **Servidor do app** (`api/faltantes.js` + `api/_lib/nucleo.js`, Vercel): monta cada dia, aplica as regras, grava o resumo do
   dia na Base SSP53 e guarda o dia pronto e a foto no Supabase.
4. **Tela** (`faltantes.html`): baixa os dias uma vez, filtra e troca de dia/aba sem esperar o servidor.

Só na linha do tempo (15/12/2026, as regras não usam): abas **Inventário** (bipagem; não tem Verificado/Pendente), **Para
Despachar** e **Poka Yoke** da Projeto_Faltante_Aduana. As regras continuam usando a Base Inventário.
Desde 15/12 também a aba **Faltante Aduana** (colunas ID_rota_entrega e Data_entrega): vira a última linha "Entrega".

Continuam na **Base SSP53**: Base Inventário (script Labor_Sorting copia da Base Mirassol a cada 1 h), Direcionamento Manual
e as abas que o app grava (Regras, Classificação manual, Responsáveis, Resumo diário (planilha nova), Colaboradores).

## 3. Cuidados
- Não renomear abas nem cabeçalhos das duas planilhas sem avisar: o painel acha as colunas pelo nome.
- As duas planilhas precisam estar compartilhadas com a conta de serviço `faltante-aduana@…iam.gserviceaccount.com`.
- A senha `FALTANTES_SEGREDO` é a mesma no Vercel e nas propriedades do script da Projeto_Faltante_Aduana. Nunca vai para o GitHub.
- Dados até 30/11/2026 (Base SSP53 antiga e arquivos "Arquivo Faltantes/Histórico" no Drive) não entram no painel.
