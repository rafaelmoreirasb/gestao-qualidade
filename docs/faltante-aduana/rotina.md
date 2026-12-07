# Rotina diária — aba Faltante Aduana

Os dados entram sozinhos (BigQuery → planilha Projeto_Faltante_Aduana → app). A parte do Rafael: **olhar o painel e decidir o
que a regra não decide.**

## Todo dia
1. Abrir **Faltante Aduana** e escolher o **dia anterior**.
2. Clicar em **Regra em aberto** (barra de "Resultado de cada faltante") e classificar cada pacote em **Sua classificação** +
   **Raciocínio**. Quando o mesmo erro pegou uma rota inteira, usar **Classificar rota inteira**.
3. Resolver os **conflitos** (sua classificação × regra), se aparecer o aviso vermelho.
4. Em **Responsáveis por ilha**, preencher as ilhas e funções do dia (ou **Copiar do dia anterior**) e mandar no WhatsApp com
   **📋 Copiar para o WhatsApp**.

## Quando algo parece errado
- Dia sem dados novos há muito tempo: conferir se o script da Projeto_Faltante_Aduana está rodando (Apps Script › Execuções).
- "Sem acesso à planilha": a planilha deixou de estar compartilhada com a conta de serviço.
- Uma regra mudada direto na aba **Regras** demora até 10 min para valer no painel.
