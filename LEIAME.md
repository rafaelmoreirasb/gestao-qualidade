# Gestão de Processo e Qualidade — Mirassol SSP53

App web da operação DHL Supply Chain Mirassol SSP53 para registrar desvios de processo, treinamentos e planos de ação.

## Situação atual: Fase 11 — Permissões (18/11/2026, no link oficial)

- **Fase 11:** nova aba **Permissões** (só Administrador). O Administrador escolhe, **conta por conta**, quais abas cada pessoa vê (**Ver**, só consulta) ou usa (**Editar**). Papel novo **Usuário** (não entra na PEL). A subaba Usuários saiu da PEL. Ver a seção "Fase 11 · Aba Permissões".
- **Fase 10:** nova aba **Faltante Aduana** (só Administrador). É o painel dos pacotes faltantes na aduana para a reunião diária, que antes rodava no Google Apps Script. Os dados continuam na planilha do Google Sheets. Ver a seção "Fase 10 · Aba Faltante Aduana" e a pasta [`docs/faltante-aduana/`](docs/faltante-aduana/contexto.md).
- Antes: Fase 9 — Calculadora PEL e contas por papel + Alterações PEL 1 (09/11/2026) e PEL 2 (11/11/2026).

- **Tela de login** por e-mail e senha (Supabase). Senha errada é recusada com a mensagem "E-mail ou senha incorretos".
- O login fica lembrado no navegador até você clicar em **Sair** (ou a sessão expirar).
- Depois de entrar: cabeçalho DHL (logo, "Gestão de Processo e Qualidade", "Mirassol SSP53"), menu com as abas que a sua conta pode abrir, seu nome, o selo do seu papel (ex.: **Administrador**) e o botão **Sair**. O Administrador vê todas; as outras contas veem só as abas liberadas para elas na aba Permissões (e a PEL, se forem Analista ou Gestão).
- **Menu:** Painel, Gemba, Torre de Aduana, Faltante Aduana, Poka-Yoke, Eficácia, Cronograma, Plano de ação, Colaboradores, PEL e Permissões. A aba aberta fica em vermelho e aparece no endereço (ex.: `#colaboradores`); ao recarregar, você continua nela. Sem login, o menu não aparece.
- **Aba ainda "Em construção":** Torre de Aduana (pausada até os nomes dos erros serem padronizados).

### Aba Painel — "Visão Geral" (funcionando)

O Painel só **lê** o banco (registros do Gemba, colaboradores, listas e treinamentos). Ele não grava nada. Ao abrir a aba, os dados são lidos de novo, então um registro feito agora no Gemba ou no Cronograma já aparece.

- **Início da contagem: 13/10/2026.** Registros anteriores continuam no banco, mas não entram no Painel. A data fica numa linha só, no topo de `js/painel.js` (constante `INICIO`).
- **Filtro de setor:** "Todos os setores" ou um **processo** do Gemba. O filtro vale **só para os desvios**; os treinamentos aparecem sempre (eles não têm processo).
- **5 indicadores do ano:** Registros (desvios + conformes + treinamentos realizados), Desvios, **Treinamentos** (quantidade de treinamentos com status **Realizado**, não de participantes; embaixo, quantos estão agendados) **Processo com mais desvios** e **Taxa de conformidade** (conformes ÷ (conformes + desvios), com "X conformes de Y observações"; respeita o filtro de processo).
- **Mapa de calor do ano: um mapa só**, com desvios e treinamentos juntos. Cores de cada dia:
  - **vermelho** = dia com desvio; quanto mais escuro, mais desvios;
  - **amarelo** = dia com treinamento **Realizado**;
  - **dividido na diagonal** (metade vermelha, metade amarela) = desvio e treinamento realizado no mesmo dia;
  - **contorno amarelo** = treinamento ainda **Agendado** (dia futuro, ou dia passado que ainda não foi marcado como realizado);
  - **cinza** = sem desvio nem treino (um dia só com conformes também fica cinza: o conforme não pinta o mapa); **tracejado** = dia futuro ou antes do início da contagem.
- **Resumo do dia:** passar o mouse num dia (ou tocar, no celular) mostra a data, a contagem ("N desvios · M conformes · K treinamentos") e a lista de desvios (hora, colaborador, processo, motivo), de conformes (com ✅) e de treinamentos (hora, tema, nº de participantes; avisa se ainda não foi marcado como realizado).
  - Pessoas registradas juntas no Gemba aparecem **numa linha só**, com todos os nomes. Se o registro tem fotos, aparece o botão **📷 Ver fotos (N)**: mostra as miniaturas e, ao clicar numa, abre a foto grande. O resumo do mapa por colaborador também tem o botão.
- No computador, o mapa abre rolado até a semana de hoje. Quando houver mais de um ano, aparece um seletor de ano.
- **Mapa por colaborador:** escolher a pessoa (Ativos primeiro; desligados aparecem com "(desligado)"). Ficha com iniciais, nome, User ext (ou matrícula antiga), setor, total de desvios, **conformes**, **conformidade %** da pessoa, **treinamentos realizados de que participou** e o desvio que mais se repete. Abaixo, o mapa só dela, com as mesmas cores e o resumo do dia.

### Aba Gemba (funcionando)

Registro rápido em passos, feito para usar também no celular.

- **No topo: ❌ Desvio ou ✅ Conforme.**
  - **Desvio** (erro encontrado): os 4 passos abaixo.
  - **Conforme** (pessoa ou processo observado fazendo certo): só **Colaboradores** (opcional) e **Processo observado**; Motivo e Ação somem. Botão verde **Salvar conforme**. Cada pessoa marcada vira **1 conforme** no nome dela; sem ninguém marcado vale como "observei o processo e estava certo".
  - Depois de salvar, a escolha (Desvio/Conforme) e o processo **continuam marcados**, para registrar o próximo em 1 ou 2 toques.
- **📅 Dia do Gemba:** calendário com **hoje** como padrão; dá para escolher um **dia passado** (desde 13/10/2026, nunca futuro) para lançar anotações de outros dias. O dia escolhido **continua marcado** depois de salvar; quando não é hoje, aparece a faixa amarela "📅 Registrando para … (não é hoje)" e o botão **Voltar para hoje**. Ao sair e entrar, volta para hoje. A hora gravada é a hora em que se salva.

1. **Colaboradores (opcional):** campo **recolhido** que mostra "Nenhum escolhido", os nomes ou "3 escolhidos: Fulano, Ciclano +1". Ao clicar, abre a **lista de todos os Ativos com caixas de seleção**, busca por nome ou matrícula e botão **Limpar**; a lista mostra uns 6 nomes e rola por dentro. Até **30 pessoas** por registro; o processo, o motivo, a ação, a observação e as fotos valem para todas. **Sem ninguém marcado**, o registro é salvo como **"Sem colaborador"**. A lista fecha sozinha depois de salvar.
2. **Processo:** botões com os itens da LISTA_PROCESSOS, mais o campo **+ Adicionar**.
3. **Motivo do erro:** lista suspensa com a LISTA_MOTIVOS_<PROCESSO> do processo escolhido, mais **+ Adicionar**. Fica apagada até escolher o processo.
4. **Ação tomada:** botões da LISTA_ACOES, mais **+ Adicionar**.

- **Observação** opcional.
- **Fotos** opcionais: botão **📷 Adicionar fotos** (no celular, tirar na hora ou escolher da galeria), até **6 fotos** por registro, com miniatura e **×** antes de salvar. Cada foto é diminuída no aparelho (lado maior até 1600 px) antes de enviar.
- Botão **Salvar registro** (mostra "(N pessoas)" quando há mais de uma). Se faltar algo, aparece "Falta escolher: …".
  - **Cada pessoa vira um desvio** (uma linha no banco), todas com o mesmo **grupo** e as mesmas fotos. Por isso o Painel, a ficha de cada um e a Eficácia contam 1 desvio por pessoa.
  - Tudo ou nada: se o envio falhar no meio, nada é gravado e as fotos já enviadas são apagadas.
- Depois de salvar, o formulário limpa, mas o **processo continua marcado**.
- O antigo quadro "Registros de hoje" saiu da tela (22/10/2026): o registro salvo aparece na hora no topo de **Todos os Gemba**; para ver só os de hoje, busque a data (ex.: `22/10`).
- **Registro sem colaborador:** 1 desvio sem pessoa ligada. Aparece como "Sem colaborador" na tabela e no Painel, **conta** nos indicadores e no mapa de calor do Painel, não entra na ficha de ninguém e **fica de fora da Eficácia** (não há pessoa para acompanhar).
- **Todos os Gemba** (no fim da aba): cartão que **começa aberto**; clicar no título ou na seta fecha e abre. Aberto, mostra a busca e a tabela com **todo o histórico**, o mais recente em cima, cerca de **5 linhas** visíveis e o resto **rolando dentro da tabela**.
  - **Uma linha por registro salvo:** Data, Hora, Pessoas, **Resultado** (selo ✅ Conforme verde ou ❌ Desvio vermelho), Processo, Motivo, Ação (no Conforme: "—"), Observação, Fotos, **lápis ✎** e lixeira. O título mostra o total ("N desvios · M conformes em K registros"). Ordem: pela **data do Gemba**, mais recente em cima.
  - **Busca por palavras:** "conforme" ou "desvio" junto com um nome (ex.: "conforme ana") mostra só os conformes daquela pessoa.
  - **Lápis ✎ (editar):** abre uma janela com o registro inteiro já preenchido: Desvio/Conforme, Dia (a hora original é mantida), **Pessoas** (caixas de seleção; quem já estava aparece marcado, mesmo se não for mais Ativo), Processo, Motivo, Ação, Observação e **Fotos** (tirar as que existem, acrescentar até 6). **Salvar alterações** grava tudo de uma vez (função `gemba_editar_registro`, tudo ou nada): quem foi desmarcado sai do registro, quem foi marcado entra. Sem ninguém marcado, vira "Sem colaborador". Cancelar, X ou Esc fecham sem mudar nada. Registro editado mostra **✎ ao lado da data** (passando o mouse: "Editado em …").
  - **Pessoas:** no máximo **2 nomes** e um selo "+N" com os demais; passando o mouse aparecem todos.
  - **Busca** (sem diferenciar acentos) por data, hora, nome, User ext ou matrícula, processo, motivo, ação ou observação. Acha também os nomes escondidos no "+N", e o nome encontrado passa a aparecer primeiro.
  - **Fotos:** "📷 N" abre as miniaturas embaixo da linha; clicar numa abre a foto grande.
  - **Busca** "sem colab" acha os registros sem colaborador.
  - **Lixeira:** apaga o registro inteiro (todas as pessoas e as fotos), com confirmação; só para corrigir lançamento feito errado.
  - O que é salvo ou excluído aparece na hora na tabela.
- **+ Adicionar** grava o item novo na lista oficial, sem duplicar. **Processo novo** cria a sua LISTA_MOTIVOS_<NOME> vazia.
- **LISTA_MOTIVOS_BK** começou vazia: os motivos reais são criados na tela.
- O registro guarda o **texto** do processo, do motivo e da ação.

### Aba Poka-Yoke (funcionando)

Base acumulada dos erros do Poka-Yoke e ranking de quem precisa de treinamento. Por enquanto o ranking mostra o **login** do usuário (ex.: `ext_mobrafae`); a ligação do login com o colaborador (matrícula e nome) virá numa alteração futura, com planilha própria.

- **4 indicadores:** Erros acumulados na base, Aguardando treinamento (usuários com "A treinar" maior que 0), Treinamentos aplicados e Erro mais pendente (tipo com mais erros ainda sem treino).
- **Ranking para treinamento** (estilo planilha), com busca pelo login:
  - colunas: caixa **treinado hoje**, posição, Usuário, **A treinar**, uma coluna por tipo de erro (erros pendentes de cada tipo), Último treino e Total histórico;
  - **cor mais forte = mais erros pendentes**; os 5 primeiros com erro pendente ficam em negrito;
  - **"A treinar"** = erros com data **depois** do último treino da pessoa (erro do mesmo dia do treino conta como tratado);
  - ordem: A treinar (maior primeiro); empate pelo total histórico. Quem está com 0 vai para o fim (o treinado mais recente por último).
- **Caixa "treinado hoje":** ao marcar, grava o treino de hoje com a quantidade de erros tratados; "A treinar" zera, a pessoa vai para o fim do ranking e o **total histórico continua**. Desmarcar (mesmo dia) serve só para corrigir marcação errada; os erros voltam para "A treinar". Usuário sem nada a treinar fica com a caixa apagada.
- **Erros por tipo:** barras com o total acumulado de cada tipo.
- **Treinamentos aplicados** (quadro amarelo): todos os treinos marcados, do mais novo para o mais antigo, com os erros tratados.
- **Base acumulada + importação** (fim da página): mostra quantos dias de dados há na base, do primeiro ao último dia, e a hora da última importação.
  - Planilha diária (.xlsx ou .csv, primeira aba), normalmente com os dados do **dia anterior**. Colunas usadas: **Data**, **User** e uma coluna por tipo de erro (Gaiola Errada, Forçou Saída, Falha PokaYoke, Problema QR, QR Sem PokaYoke). **Total Errado** e **%Bipes Corretos** são ignorados (o total é calculado somando os tipos).
  - Os nomes das colunas são comparados sem acento, espaço, hífen e maiúsculas ("Falha PokaYoke" = "Falha Poka-Yoke").
  - A planilha é **somada** à base. Cada dia + usuário + tipo entra uma vez só: importar o mesmo dia de novo **não duplica** (a mensagem mostra quantos já estavam na base). Se o mesmo usuário aparecer duas vezes no mesmo dia do mesmo arquivo, os números são somados.
  - Datas aceitas: data do Excel, 13/10/2026, 13/10/26 ou 2026-10-13 (sempre dia/mês/ano). Linha sem Data ou User válidos é ignorada; data no futuro é recusada; coluna que não é tipo da LISTA_ERROS_POKAYOKE é avisada e não entra. O login é guardado em minúsculas.
  - Erros importados não são alterados nem apagados pela tela (base acumulada).
- **Tipos de erro** = itens ativos da **LISTA_ERROS_POKAYOKE** (Gaiola Errada, Forçou Saída, Falha Poka-Yoke, Problema QR e, desde 14/10/2026, **QR Sem PokaYoke**).
- Os treinos do Poka-Yoke **não** entram no Cronograma nem no mapa de calor do Painel, mas **entram na aba Eficácia**.
- Ao abrir a aba, os dados são lidos de novo.

### Aba Eficácia — "Eficácia do Treinamento" (funcionando)

Mostra se as pessoas param de repetir o erro depois de um treino. A aba só **lê** o banco (registros do Gemba, colaboradores, treinos e erros do Poka-Yoke); não grava nada. Ao abrir a aba, os dados são lidos de novo. Usa todo o histórico (não usa a data de início do Painel).

- **O que conta como treino:**
  - **Gemba:** cada **desvio registrado** (a ação tomada no Gemba é a intervenção). Registros **Conforme** e "Sem colaborador" ficam de fora. O acompanhamento começa no dia do registro.
  - **Poka-Yoke:** cada marcação **"treinado hoje"**. O erro treinado são os tipos que estavam pendentes naquele dia (ex.: "Gaiola Errada (3), Forçou Saída (1)"). A pessoa aparece pelo login ext_.
  - **Torre de Aduana:** pausada; o botão mostra o aviso "ainda sem dados".
  - Os treinamentos do Cronograma **não** entram na Eficácia (eles não dizem qual erro foi treinado).
- **Regra dos 30 dias:**
  - **Reincidiu** = repetiu o **mesmo erro** em até 30 dias depois do treino. No Gemba, mesmo colaborador + mesmo processo + mesmo motivo; no Poka-Yoke, novo erro de um dos tipos que estavam pendentes. Mostra "Reincidiu após N dias".
  - **Eficaz** = passaram os 30 dias sem repetir.
  - **Em acompanhamento** = ainda dentro dos 30 dias: "Dia N de 30", com barrinha amarela.
  - Erro no **mesmo dia** do treino não conta como reincidência.
- **Filtro de origem:** Todas, Gemba, Torre de Aduana e Poka-Yoke. Vale para tudo na aba.
- **Treinos eficazes** (quadro amarelo): percentual = eficazes ÷ (eficazes + reincidiram), a frase "X de Y treinos sem repetir o erro em 30 dias", a barra Eficaz (preto) / Reincidiu (vermelho) / Em acompanhamento (amarelo claro) e a comparação do mês atual com o anterior em pontos percentuais.
- **Eficácia por mês:** os últimos 4 meses, pelo **mês em que o resultado saiu** (dia da reincidência ou fim dos 30 dias). Mês atual em vermelho; "—" = sem resultado no mês.
- **Onde o treino menos funciona:** os 4 erros com maior proporção de reincidência (Gemba: "Processo · Motivo"; Poka-Yoke: cada tipo), ex.: "1 de 2 reincidiram".
- **Acompanhamento dos treinados** (tabela estilo planilha): Colaborador, Origem, Erro treinado, Treinado em e Situação, com filtros Todos / Reincidiram / Em acompanhamento / Eficazes.
  - Ordem: Reincidiu primeiro, depois Em acompanhamento, depois Eficaz; dentro de cada grupo, o mais recente primeiro.
  - **Linha vermelha clara** = reincidiu. Desligado aparece com "(desligado)" em cinza.
  - Mostra até 500 linhas; acima disso, use os filtros.
- O prazo de 30 dias fica numa linha só, no topo de `js/eficacia.js` (constante `DIAS_ACOMPANHAMENTO`).

### Aba Cronograma (funcionando)

- Botão vermelho **+ Novo treinamento / Fechar** abre e fecha o formulário. Ao abrir a aba, o formulário fica **fechado**.
- **Novo treinamento:** Tema, Data, Horário (começa em 08:00) e **Carga horária** (obrigatória, começa em branco, formato horas:minutos — ex.: 00:10 ou 01:30; digitando só os números os dois-pontos entram sozinhos). Os participantes são acrescentados depois.
- **Repetir em vários dias:** marcando essa opção aparecem **Até** (data final) e os dias da semana (Seg a Sex já vêm marcados; ao ligar, "Até" sugere a sexta seguinte). O app mostra quantos serão criados, pede confirmação e cria **um treinamento separado para cada dia** (cada um com participantes, status e anexos próprios). Máximo de 60 por lançamento; se algo falhar, nada é gravado.
- **Calendário do mês** com setas de mês anterior/seguinte:
  - treino **Agendado** em amarelo, **Realizado** em preto com **✓ verde**, **Atrasado** (data passou e não foi marcado como realizado) em amarelo com faixa vermelha;
  - **sábado e domingo** com fundo amarelo bem clarinho; hoje com contorno vermelho;
  - mostra **até 4 treinos por dia**; acima disso, "+N treinamento(s)";
  - clicar num dia com treino abre o treino; num dia vazio, abre o formulário com aquela data.
- **Exportar PDF:** abre a janela de impressão só com o calendário do mês, em A4 deitado; escolha "Salvar como PDF" (se faltar cor, marque "Gráficos de plano de fundo").
- **Tela cheia:** o calendário ocupa a tela toda; Esc ou "Sair da tela cheia" volta. No iPhone ele só ocupa a página inteira.
- O calendário ocupa a **largura toda** (o quadro "Aguardando participantes" foi retirado em 23/10/2026). Treinos sem participantes aparecem na tabela com "Nenhum participante ainda" em vermelho; os atrasados têm faixa vermelha no calendário e chip "Atrasado"; a busca por "agendado" ou "atrasado" mostra só esses.
- **Todos os treinamentos:** tabela com Data, Hora, Carga, Tema, Participantes (no máximo **2 nomes** + selo **"+N"**, como no Gemba; passando o mouse aparecem todos; vermelho = nenhum participante ainda), Situação (Realizado com ✓ verde), **Anexos** (ícones verdes de foto e lista; clicar abre o arquivo), botão **Participantes** e lixeira (só para lançamento errado; apaga junto a lista de participantes e os anexos).
  - Mostra **6 linhas**; o resto rola dentro da tabela (cabeçalho fixo). Datas mais recentes primeiro.
  - **Busca** no topo: data (ex.: "15/10" ou "/10"), tema, participante (nome, User ext ou matrícula) e situação (agendado, hoje, atrasado, realizado), sem diferenciar acento ou maiúscula. Quem bate com a busca aparece entre os 2 nomes visíveis. O título mostra "· N de M" quando filtra.
- **Janela do treinamento** (botão Participantes, clique no calendário ou no quadro da direita):
  - **Carga horária** editável, com botão **Salvar**;
  - **Status:** "Marcar como realizado" (exige pelo menos 1 participante e data de hoje ou anterior) e "Voltar para agendado" (para corrigir engano). Um treino Realizado não pode ficar sem participantes;
  - **Anexos:** **Foto da turma** (JPEG ou PNG) e **Lista de presença** (PDF, até 10 MB), 1 de cada por treino, com **Anexar / Ver / Trocar / 🗑**. A foto é diminuída no navegador antes de enviar (lado maior até 1600 px). **Ver** abre o arquivo numa aba nova (link temporário de 1 hora). Trocar ou remover apaga o arquivo anterior;
  - **Participantes:** caixas de seleção com busca por nome, User ext, matrícula ou CPF; só **Ativos** (um desligado que já participou continua aparecendo, marcado "desligado"). Cada caixa é gravada na hora; **Concluir** só fecha.
- Situação mostrada: **Realizado** (marcado por você), **Atrasado**, **Hoje** ou **Agendado**.

### Aba Plano de ação (funcionando)

Ações no formato **5W2H**, com Origem e Status.

- Botão vermelho **+ Nova ação / Fechar** abre e fecha o formulário.
- **Formulário 5W2H:** O quê (WHAT), Por quê (WHY), Onde (WHERE), Quem (WHO), Quando (WHEN, o prazo), Como (HOW) e Quanto custa (HOW MUCH), mais **Origem do problema** (Gemba, Torre de Aduana ou Poka-Yoke).
  - **O quê, Quem e Quando são obrigatórios.** Se faltar algum, aparece "Preencha: …".
  - **Onde** é uma lista com os processos da **LISTA_PROCESSOS** (os mesmos do Gemba, inclusive os criados lá). Não há "+ Adicionar" nesta aba: processo novo é criado só no Gemba.
  - **Quem** e **Quanto** são texto livre (ex.: "Sem custo / R$ 250,00").
  - Toda ação nova entra como **Não iniciada**.
- **Alterar uma ação:** o **lápis** na linha abre o mesmo formulário já preenchido ("Alterar ação nº X"), com **Salvar alterações** e **Cancelar**. O Status não fica no formulário; ele muda na própria linha.
- **4 indicadores:** Ações abertas, Em andamento, Atrasadas (vermelho) e Concluídas. Contam todas as ações, sem filtro.
- **Filtros:** Abertas (o padrão), Atrasadas, Concluídas e Todas, mais a lista de Origem.
- **Tabela estilo planilha:** Nº, O quê, Por quê, Onde, Quem, Quando, Como, Quanto, Origem, Status, lápis e lixeira.
  - **Nº** é o número fixo da ação no banco (não muda quando outra é excluída).
  - **Status na própria linha** (Não iniciada, Em andamento em amarelo, Concluída em cinza), gravado na hora.
  - **Contagem de prazo** embaixo da data: "Faltam Nd", "Vence hoje" ou "Atrasada Nd" (usa a data do dia no aparelho).
  - **Linha vermelha clara** = prazo vencido e ação não concluída. **Linha cinza com O quê riscado** = concluída.
  - Ordem: abertas primeiro, pelo prazo mais próximo; concluídas no fim.
- **Lixeira** só para corrigir lançamento feito errado. Para encerrar uma ação, mude o Status para Concluída.
- Ao abrir a aba, os dados são lidos de novo (assim um processo criado agora no Gemba já aparece em Onde).

### Aba Colaboradores (funcionando; base nova desde 21/11/2026)

- **Título com contagem:** total, ativos e desligados.
- **Lista estilo planilha:** #, Nome, **User ext**, CPF (completo, 000.000.000-00), **Tipo** (DHL, Full ou Diaristas), Status, Treinamentos e lixeira. Busca por nome, User ext, matrícula antiga, tipo, status ou **CPF** (com ou sem ponto e traço, a partir de 3 números).
- **Adicionar manualmente:** Nome (obrigatório), User ext, CPF (opcional, 11 números) e Tipo. CPF ou User ext repetido é recusado. Quem for adicionado à mão e não estiver na Base SSP53 vira Desligado na próxima atualização automática.
- **Status na própria linha:** Ativo (verde) ou Desligado (vermelho, nome riscado, vai para o fim da lista).
- **Treinamentos:** quantos treinamentos com status **Realizado** a pessoa participou (atualiza ao abrir a aba).
- **Regra:** quem sai da empresa vira **Desligado** e o histórico continua. A **lixeira** é só para corrigir cadastro errado. Quem tem registro no Gemba ou participou de treinamento **não pode ser excluído**.
- **Base SSP53 (atualização automática):** a importação de planilha **saiu**. A lista fica igual à aba **Colaboradores** da planilha **Base SSP53** (colunas Nome, CPF, User ext e Tipo, preenchida pelo Apps Script `colaboradores.gs` a cada 1 hora). Ao abrir a aba, quem tem **Editar** em Colaboradores confere a base (no máximo a cada 10 minutos; botão **Atualizar agora** para conferir na hora):
  - quem é **novo** entra como Ativo (sem matrícula); quem **não está na base** vira **Desligado**; quem estava Desligado e **voltou** é reativado; Nome, User ext, CPF e Tipo são atualizados com os da base;
  - a pessoa é reconhecida pelo **CPF**; sem CPF igual, pelo **User ext**; sem os dois, pelo **nome** (só se o CPF não for diferente). Quem é reconhecido continua no **mesmo cadastro**, então todo o histórico (Gemba, Cronograma, Painel, Eficácia) continua ligado;
  - campo vazio na base não apaga o que já estava guardado;
  - **trava de segurança:** se a base vier vazia ou se mais de **20% dos ativos** fossem virar Desligado, nada é gravado sozinho: aparece o resumo com a lista de nomes de cada grupo e os botões **Aplicar mesmo assim** e **Agora não**;
  - depois de cada atualização aparece o resumo do que mudou. Ninguém é excluído;
  - quem tem só **Ver** vê a lista, mas não dispara a atualização.
- A leitura da Base SSP53 é feita pela função `api/colaboradores.js` (mesma ligação com o Google do Faltante Aduana; só responde para Administrador ou conta com Colaboradores em Editar). Quem grava é a própria tela, com as regras do banco.
- **Gemba, Painel e Cronograma** mostram o **User ext** ao lado do nome (no lugar da matrícula) e buscam por nome, User ext, matrícula ou CPF. Quem só tem a matrícula antiga (ex.: desligados antigos) continua mostrando a matrícula.

## Fase 10 · Aba Faltante Aduana (desde 17/11/2026)

Painel dos pacotes **faltantes na aduana** para a reunião diária. Veio do projeto `rafaelmoreirasb/painel-faltantes`, que antes
rodava como Web App do Google Apps Script.

**Os dados continuam na planilha do Google Sheets** **"Base SSP53"** (desde 17/11/2026; antes era a "Conteneirização de Pacotes - Base SSP53"). O app só lê e apresenta. A
classificação manual e os responsáveis por ilha também são gravados lá.

**O que a aba mostra**
- Cada pacote com `Estado = Faltante` na aba Aduana, no dia escolhido.
- A **linha do tempo** de cada pacote:
  - começa no 1º bipe do pacote no dia na aba Histórico (o sorting) e vai até 48 h depois (36 h até 17/11/2026);
  - junta Histórico, Auditoria de Carrinho, Aduana, Problem Solving, Inventário, Torre Aduana e Direcionamento Manual.
- A **classificação** de cada pacote:
  - feita pelas regras R01–R06 (aba `Regras` da planilha + `js/faltantes-regras.js`);
  - ou feita à mão nas duas últimas colunas, e a manual sempre vence a regra;
  - quando a classificação manual e uma regra discordam, o painel pergunta qual manter.
- **Volumoso × Sorting**: o pacote é Volumoso se o ID está na aba One Bipe. Há botões de filtro e uma etiqueta em cada pacote.
- **Período** (desde 21/11/2026): **Um dia** ou **Escolher período** com **De** e **Até** (qualquer dia, ex.: de quarta a quarta), com dados da aba `Resumo diário`. Começa nos últimos 7 dias até o dia mais recente.
- **Indicadores no topo** (sempre, no dia e no período, mudam com o filtro): **Total de faltantes**; rosca **Sorting × Volumoso** com o total no meio (e "Sem tipo" quando houver); **Quem errou: DHL · Diaristas · Full** (reservado: aguardando definir como atribuir o erro; a aba Colaboradores já tem a coluna Tipo).
- **Planilha de dados nova** (desde 07/12/2026): o painel lê Aduana (aba **Aduana/Auditoria**), Histórico (aba
  **Conteinerização**), **Auditoria de Carrinho** e Problem Solving (aba **Solução de Problema**) da planilha
  **Projeto_Faltante_Aduana** (ID no `api/faltantes.js`; compartilhada como Leitor com a conta de serviço), que é pequena
  (alimentada pelo BigQuery e limpa sozinha). Volumoso × Sorting vem da coluna Tipo_pacote da Aduana (não usa mais a One
  Bipe). Rota do painel = Gaiola + "_" + Ciclo (ex.: J11_PM1). Base Inventário, Direcionamento Manual, Regras,
  Classificação manual, Responsáveis, Resumo diário e Colaboradores continuam na Base SSP53. Como a planilha nova apaga o
  carrinho depois de 48 h, a conta da gaiola fica guardada no Supabase (cache, 180 dias) na primeira vez que o dia é
  calculado. Para voltar a ler tudo da Base SSP53: variável FALTANTES_PLANILHA_DADOS = nao no Vercel.
  **A base nova começa em 01/12/2026** (novembro não entra): a lista de dias e o período só mostram de 01/12 em diante, o
  resumo do período fica na aba **Resumo diário (planilha nova)** da Base SSP53 e o quadro de recuperar novembro não aparece.
  **Atualização automática:** o script da planilha nova (`apps-script/projeto-faltante-aduana/codigo-v7.gs`) avisa o app
  quando entra dado novo (Aduana, Conteinerização, Solução de Problema ou Carrinho); o app recalcula os dias recentes e o
  painel aberto se atualiza em até 1 min. Precisa das propriedades APP_URL e FALTANTES_SEGREDO nesse script.
- **Velocidade (desde 07/12/2026):** na 1ª abertura vem tudo num pedido só (`painelCarga`: lista de dias, o dia, classificações,
  regras e responsáveis de todos os dias); logo depois a tela baixa os outros dias em segundo plano (`painelVariosDias`, 5 por
  pedido). Tudo fica guardado na tela: trocar de dia, filtro ou entre Faltantes e Responsáveis não espera o servidor. Quando a
  planilha avisa que chegou dado novo (versão, conferida a cada 1 min) e a cada 5 min, só os dias que mudaram são buscados de novo,
  em segundo plano (sem redesenhar enquanto você digita). No servidor, Classificação manual e Regras ficam guardadas no app por
  10 min (salvar atualiza na hora; mudança feita direto na aba Regras da planilha aparece em até 10 min) e o login é conferido uma
  vez a cada 2 min.
- **Foto do dia** (desde 25/11/2026): a planilha guarda só 15 dias, mas o painel guarda uma **foto** de cada dia encerrado
  (janela de 48 h de todos os pacotes fechada) no Supabase, tabela `faltantes_foto` (`sql/020_faltantes_foto.sql`), para
  sempre. A foto é tirada sozinha a cada aviso da planilha (até 2 dias por aviso) e regravada sempre que o dia é recalculado
  enquanto ainda está na planilha. A lista "Dia analisado" junta os dias da aba Aduana com os dias que só têm foto (marcados
  "· foto"); ao abrir um deles aparece o aviso "📷 Foto do dia". Filtros, tabela, regras, classificação manual e rota inteira
  funcionam igual (as classificações continuam na aba Classificação manual). Card **Recuperar dias arquivados
  (Administrador)**, no fim da página: com os links dos arquivos "Arquivo Faltantes AAAA-MM" e "Arquivo Histórico AAAA-MM
  (quinzena)" (compartilhados como Leitor com a conta de serviço), monta a foto dos dias que já tinham saído da planilha.
- **Classificar rota inteira** (desde 25/11/2026): quadro acima da tabela Pacote a pacote. Escolha a rota (com a quantidade de
  faltantes do dia), a classificação e o raciocínio e clique em Aplicar: todos os faltantes do dia daquela rota recebem a mesma
  classificação na aba Classificação manual (uma linha por pacote, gravadas de uma vez). Pacote que você já classificou fica como
  está. Quem só tem permissão de Ver não vê o quadro. Segue os filtros da tabela: ao clicar numa barra de "Resultado de cada
  faltante" (e/ou no Tipo, ou em "só conflitos"), a lista de rotas e o Aplicar valem só para os pacotes com esse filtro; o quadro
  mostra o filtro em uso e tem "Limpar filtro".
- **Pacote a pacote › Resultado** (desde 25/11/2026): embaixo do resultado aparece só o número da regra (ex.: "Regra R07"); a
  pergunta completa fica em Regras em uso.
- **Pacote a pacote › Auditoria de carrinho** (desde 25/11/2026): Sim/Não (registro na aba Auditoria de Carrinho dentro da
  janela; se tiver mais de um, o mais recente), quem auditou (Rep auditoria), gaiola, estado e a conta daquela gaiola no dia com
  aquele auditor: quantos bipou Sorting e Volumoso (Correto ou A mais; tipo pela aba One Bipe) e quantos ficaram sem bipar
  (Faltante ou Pendente). A busca acha também pelo auditor e pela gaiola.
- **Regras em uso** fica no fim da página, fechada; abre na setinha. Os Responsáveis continuam onde estavam.
- **Responsáveis por ilha**: sub-aba própria. Ilha = letra da rota. Quem tem erro de conteinerização em pacote Volumoso
  aparece como "cobrar: Nome".
  Desde 23/11/2026 tem também as **Funções do dia** (Bipagem, Indução, Tracionando, 5S, Gemba, PS, Assistente e Coordenador): 1 pessoa em cada, com
  **+ Acrescentar** para pôr mais. Ficam na mesma aba **Responsáveis** da planilha, com a "ilha" `F:FUNÇÃO:número`
  (ex.: `F:BIPAGEM:1`), e não entram na conta de erros por responsável. Ao lado de cada nome aparece **DHL**, **Diarista** ou
  **Full** (coluna Tipo da aba Colaboradores). O botão **📋 Copiar para o WhatsApp** copia o texto
  "*Layout Volumoso (dia)*" com as ilhas e as funções preenchidas. "Copiar do dia anterior" também copia as funções.
- **Atualiza sozinho quando a planilha recebe dados novos:** depois de importar (relatórios, Inventário, Histórico,
  Direcionamento ou Torre), o Apps Script da Base SSP53 avisa o app (`relAvisarApp`, com a senha `FALTANTES_SEGREDO`); o app
  recalcula os 3 dias mais recentes e a tela aberta confere a cada 1 min se há versão nova e recarrega sozinha (os dados
  aparecem 1 a 2 min depois da importação). Além disso, recarrega a cada 5 min. (Desde 07/12/2026 não tem mais o botão Atualizar agora: a atualização é só automática.)
- Para achar um dia, o app lê a coluna de data e depois **só os blocos de linhas daquele dia** (as abas não ficam em ordem
  de data, porque cada importação vai para o fim).

**Abas que a planilha Base SSP53 precisa ter** (nomes iguais, porque o painel acha as colunas pelo cabeçalho): Aduana,
Histórico, Auditoria de Carrinho, Problem Solving, **Base Inventário**, Torre Aduana, Direcionamento Manual e One Bipe. O inventário
vem da aba **Base Inventário**, que desde 23/11/2026 é copiada a cada 1 hora da aba BASE INVENTARIO da Base Mirassol Oficial
(só de 01/11/2026 em diante; não é apagada). A aba **Histórico** guarda só os últimos 15 dias: as linhas mais velhas vão toda
madrugada para as planilhas **Arquivo Histórico AAAA-MM (1ª/2ª quinzena)** na pasta Faltantes – Arquivo, onde você pode abrir.
**Os 4 relatórios do dia** (Inventário, Aduana, Auditoria de Carrinho e Problem Solving) entram juntos pela pasta **Importar
Inventário** do Drive, pelo Apps Script da Base SSP53 (código em [`apps-script/base-ssp53/`](apps-script/base-ssp53/); instalação em
[`docs/faltante-aduana/importador.md`](docs/faltante-aduana/importador.md)). Em 17/11/2026
**faltavam Aduana, Auditoria de Carrinho e Problem Solving** (a função `migrarAbasPlanilhaAntiga` traz o histórico da planilha antiga):
sem a aba **Aduana** o painel mostra "Ainda não há faltantes na aba Aduana". As abas Regras, Classificação manual, Resumo diário e
Responsáveis o app **cria sozinho** na primeira vez que precisar; para não perder o que já foi classificado, copie-as da planilha
antiga. A lista completa de abas e colunas está em [`docs/faltante-aduana/contexto.md`](docs/faltante-aduana/contexto.md), seção 4.

**Quem vê**: só o **Administrador**, como as outras abas. O servidor também confere o papel antes de responder.

**Como funciona**
- A tela fica em `faltantes.html` e abre numa moldura dentro da aba (`js/faltantes.js`).
- A tela pede os dados à função do Vercel `api/faltantes.js`, mandando o login do app.
- A função lê e grava a planilha pela **Google Sheets API**, com uma **conta de serviço**.
- O resultado calculado fica alguns minutos na tabela `faltantes_cache` do Supabase, para o painel abrir rápido:
  - dia recente: 10 min;
  - dia antigo: 6 h;
  - nomes, responsáveis e One Bipe: 10 min.
- Ao recalcular um dia, o servidor regrava as linhas desse dia na aba `Resumo diário`, que é a base do período.

### Como ligar (uma vez só, nesta ordem)

1. **Supabase**: SQL Editor > New query > colar `sql/016_faltantes_cache.sql` > Run.
2. **Google Cloud** (console.cloud.google.com, com a conta que vai ser dona da chave):
   1. Crie um projeto, por exemplo "faltante-aduana".
   2. Vá em **APIs & Services > Library**, procure **Google Sheets API** e clique em **Enable**.
   3. Vá em **IAM & Admin > Service Accounts > Create service account**. Dê um nome, por exemplo "faltante-aduana", e clique em **Done**. Não precisa de papel.
   4. Abra a conta criada, vá em **Keys > Add key > Create new key > JSON**. Um arquivo `.json` é baixado. **Guarde em lugar seguro e
      nunca suba no GitHub.**
3. **Planilha**: abra a planilha **Base SSP53** e clique em **Compartilhar**. Cole o e-mail da conta de serviço (termina em
   `iam.gserviceaccount.com`, está no arquivo JSON em `client_email`) como **Editor**. Se a DHL não deixar compartilhar com esse
   e-mail, pare aqui e avise.
4. **Vercel** > projeto gestao-qualidade > **Settings > Environment Variables**. Crie as 4 variáveis abaixo (Production e
   Preview):

   | Nome | Valor |
   |---|---|
   | `GOOGLE_SA_JSON` | o conteúdo inteiro do arquivo `.json` (abrir no Bloco de Notas, copiar tudo e colar) |
   | `PLANILHA_ID` | `1m2rcujuC2w5qIsrm81nBdTgJxZv3HuukhMTtQBmIH8E` (planilha **Base SSP53**) |
   | `SUPABASE_URL` | o mesmo endereço que está em `js/supabase.js` |
   | `SUPABASE_SERVICE_ROLE` | Supabase > Project Settings > API Keys > **secret key** (a chave secreta; nunca vai para o código) |
   | `FALTANTES_SEGREDO` | uma senha longa (32 letras e números), a **mesma** da propriedade `FALTANTES_SEGREDO` do Apps Script da Base SSP53. Com ela a planilha avisa o app que recebeu dados novos |

   Depois disso, faça um **Redeploy** para as variáveis valerem.
5. Abra o link de teste, entre como Administrador e abra **Faltante Aduana**. Confira um dia que você conhece.
6. Quando estiver tudo certo, **desligue o painel antigo no Apps Script** (projeto "Importar Relatórios"):
   - em **Triggers**, apague o gatilho `painelPreparar`;
   - em **Deploy > Manage deployments**, arquive o Web App.
   
   Os outros gatilhos **continuam**, porque eles **gravam** os dados na planilha: `importarRelatorios`, `arquivarAntigos`, Histórico,
   Direcionamento e o script da Torre.

### Roteiro de teste (link de teste, entrando como Administrador)

1. O menu mostra **Faltante Aduana**. Abrir a aba: aparece o painel com o dia mais recente, os números e "Dados preparados às…".
2. Escolher um dia que você conhece: conferir a quantidade de faltantes e 2 ou 3 linhas do tempo.
3. **Tipo: Volumoso / Sorting**: os botões filtram, e cada pacote tem a etiqueta.
4. Classificar um pacote "em aberto" (Sua classificação + Raciocínio): conferir a linha nova na aba **Classificação manual** da
   planilha, com o seu e-mail.
5. Sub-aba **Responsáveis por ilha**: preencher uma ilha e conferir na aba **Responsáveis** da planilha. Testar "Copiar do dia
   anterior".
6. **Escolher período** (De/Até, ex.: de quarta a quarta): aparecem os indicadores do topo, a evolução por dia e os rankings (só Volumoso).
7. No celular: a aba abre e não rola para o lado.
8. Entrar com uma conta de **Analista**: a aba Faltante Aduana não aparece.

Depois de aprovado: Pull request `teste` → `main` e, no Apps Script, desligar o painel antigo (passo 6 do "Como ligar").

Documentos da aba (regras, rotina diária, decisões, contexto geral e importador): pasta
[`docs/faltante-aduana/`](docs/faltante-aduana/contexto.md).

Se aparecer "Falta configurar no Vercel: …", falta alguma das variáveis acima. "Sem acesso à planilha" quer dizer que a planilha
não foi compartilhada com a conta de serviço.

## Fase 11 · Aba Permissões (desde 18/11/2026)

A aba **Permissões** (`#permissoes`, depois da PEL) só aparece para o **Administrador**. É uma tabela tipo planilha: **uma linha por conta** e **uma coluna por aba** do app.

- **Colunas:** Nome / e-mail, Site, Criada em, **Papel** e uma coluna para cada aba: Painel, Gemba, Faltantes, Responsáveis por ilha, Poka-Yoke, Eficácia, Cronograma, Plano de ação e Colaboradores. A última coluna (**PEL**) só informa: a PEL é decidida pelo papel.
- **Em cada aba:** **—** (sem acesso), **Ver** (amarelo claro) ou **Editar** (preto). **Salva na hora**; vale quando a pessoa recarregar a página ou entrar de novo.
  - **Ver** = a pessoa abre a aba e consulta tudo; os botões de gravar, apagar, importar e "+ Adicionar" não aparecem, os campos de status ficam travados e o título mostra o selo **"Só ver"**.
  - **Editar** = usa a aba inteira, como o Administrador.
- **Papéis:** Pendente (conta nova, não entra), **Usuário** (vê só as abas marcadas; sem PEL), Analista e Gestão (PEL como antes + as abas marcadas), Administrador (tudo, sem precisar marcar) e Bloqueado (não entra; as abas marcadas ficam guardadas e travadas).
- **Filtros** por papel (Pendentes com o número de contas esperando) e **busca** por nome ou e-mail. Conta Pendente fica com a linha amarela. O Administrador não muda o próprio papel. Usuário sem nenhuma aba marcada vê o aviso "Nenhuma aba liberada".
- **No banco** (`sql/017_permissoes_por_aba.sql`): campo `abas` em `pel_perfis` (ex.: `{"gemba":"editar","painel":"ver"}`), mapa `gq_tabela_abas` (qual aba lê e qual grava cada tabela/pasta) e a função `gq_pode`. A tranca antiga "só Administrador" (`gq_so_administrador`) foi trocada por regras por aba: para **ler** uma tabela é preciso Ver numa aba que a usa (ex.: Painel lê Gemba e Cronograma); para **gravar**, Editar na aba dona dela. Tabela fora do mapa (ex.: Torre) continua só do Administrador.
- **Faltante Aduana (desde 25/11/2026, duas colunas):** **Faltantes** (sub-aba Faltantes: classificação, rota inteira, resumo)
  e **Responsáveis por ilha** (sub-aba Responsáveis), cada uma com —/Ver/Editar. O item Faltante Aduana aparece no menu com
  qualquer uma das duas; dentro do painel só aparece a sub-aba liberada (só Responsáveis = abre direto nela). O servidor
  (`api/faltantes.js`) confere cada parte: salvar responsável exige Editar em Responsáveis; o resto, Faltantes. Ler os
  responsáveis (quadro "Erros por responsável") vale para quem tem qualquer uma das duas. Permissão nova guardada em
  `pel_perfis.abas` como `"responsaveis"`; o `sql/019_permissao_responsaveis.sql` copiou para ela o nível que cada conta já
  tinha em Faltante Aduana.
- **Desfazer:** `sql/desfazer-017.sql` volta a regra "só o Administrador mexe nas abas" (as marcações ficam guardadas, sem efeito).
- **Atenção (CPF):** quem tem Ver numa aba que lê colaboradores (Painel, Gemba, Eficácia, Cronograma, Colaboradores) não vê o CPF na tela dessas abas, mas tecnicamente conseguiria lê-lo pelo banco (a regra é por linha, não por coluna).

## Aba Calculadora PEL e contas por papel (desde 03/11/2026)

A aba **PEL** (`#pel`) calcula a nota trimestral do PEL de cada site. Com ela, o app passou a aceitar **cadastro de contas** (só e-mail @dhl.com) e a ter **papéis**:

| Papel | O que vê e faz |
| --- | --- |
| Pendente | Conta recém-criada. Vê só o aviso "Conta aguardando liberação" |
| Analista | **Só a aba PEL**: preenche os meses da calculadora **do próprio site**. Não muda metas, pesos nem textos |
| Gestão | **Só a aba PEL**: Visão geral de **todos os sites** e calculadora de qualquer site em modo leitura. **Não** edita indicadores (desde 09/11/2026) |
| Administrador | **Todas as abas do app** (Painel, Gemba, Colaboradores etc.) + PEL completa: **Editar indicadores** (nomes, descrições, fórmulas, pesos e metas, valem para todos os sites) e subaba **Sites e trimestre**. Aprovar contas e escolher papel e abas: aba **Permissões** (desde 18/11/2026). Também pode preencher qualquer site |
| Usuário | (desde 18/11/2026) **Não entra na PEL**: vê só as abas marcadas na aba Permissões |
| Bloqueado | Conta sem acesso |

- **Quem já tinha login** antes do `sql/011_pel_login.sql` virou Administrador automaticamente (a sua conta).
- **Criar minha conta** (tela de login): nome, e-mail **@dhl.com**, **Site** (ex.: `SSP53`), **Cidade** (ex.: `Mirassol-SP`), **Regional** (ex.: `SPI`) e senha (mínimo 8 caracteres), todos obrigatórios. A conta nasce **Pendente**. E-mail de outro domínio é recusado na tela e, no banco, não ganha perfil nem acesso.
- **O site vem do cadastro:** o banco cadastra o site informado (se ainda não existir) e liga a conta a ele. Se o site já existe, a conta entra nele e valem a Cidade e a Regional do primeiro cadastro. O Administrador não cadastra sites. Site digitado errado: bloquear a conta e a pessoa cria outra (ou excluir a conta em Supabase → Authentication → Users).
- **As outras abas ficam trancadas no banco:** desde a Fase 11, cada tabela e pasta de fotos e anexos só abre para o Administrador ou para quem tem a aba liberada na aba Permissões (Ver para ler, Editar para gravar). Sem a aba liberada, a conta não lê nem grava nada dela, mesmo digitando o endereço (ex.: `#gemba`).
- **Liberação:** na aba **Permissões** (antes, subaba Usuários da PEL) o Administrador aprova, escolhe o **papel** e as abas; o site da conta aparece como texto (Site · Cidade · Regional) e não é trocado pela tela. O Administrador não consegue tirar o próprio acesso de administrador.
- **A aba PEL abre sempre na Visão geral** (Administrador e Gestão; o Analista vai direto à calculadora do site dele). Na Calculadora, os blocos Segurança, Eficiência e Processos começam sempre **fechados**.
- **Topo da Calculadora** no padrão DHL: título "Calculadora PEL" grande com faixa vermelha e a faixa do site em amarelo DHL com linha vermelha (site em letra grande, ex.: **SSP53 · Mirassol-SP**). O selo **Soma dos pesos** fica no fim da calculadora, abaixo de Processos.
- **Tela do Analista** mais limpa: sem o texto da regra, sem "Expandir todos", sem a nota "A média de cada indicador…" e sem "N/A nos meses".
- **Visão geral:** quantos sites há em cada faixa e a tabela Regional (estreita), Site (centralizado, ex.: `SSP53 · Mirassol-SP`), Trimestre, Segurança, Eficiência, Processos, Nota final, Classificação, **Atualizado em** e **Atualizado por** (nome de quem salvou por último; os dois em letra pequena). A linha de cada site é o resultado do **trimestre**. Clicar num site abre a calculadora dele.
  - **Seta à esquerda** (começa fechada): abre uma linha **por mês já lançado** (mês sem nenhum valor não aparece; site sem nada lançado fica sem a seta), com Segurança, Eficiência, Processos, Nota e Classificação **só daquele mês**, mais **Atualizado em** e **Atualizado por** daquele mês. A data e a pessoa de cada mês são guardadas a partir de 11/11/2026 (meses mexidos antes aparecem com "—" até alguém mexer de novo).
- **Gravação:** o que o analista digita é salvo sozinho em menos de 1 segundo ("Salvo às 14:32"). O que o Administrador muda em **Editar indicadores** vale para todos os sites. O Analista não vê a opção "N/A nos meses" (pode digitar N/A no mês).
- **Trimestre:** em **Sites e trimestre**, o Administrador define o nome (ex.: `Q4 2026`) e os três meses. Trocar o trimestre faz todos os sites começarem do zero; os anteriores ficam guardados no banco.
- **Regra de cálculo:** média dos meses preenchidos dentro da meta soma 100% do peso; fora, soma 0%. N/A segue a opção de "N/A nos meses".
  - **Sentido da meta** (símbolo ao lado da Meta): **≥** = quanto maior, melhor; **≤** = quanto menor, melhor. De fábrica são **≤** os 4 subitens do **BPP**, o **Delay GM** e qualquer indicador com **"Delay"** no nome (ex.: Delay H&B); os outros são ≥. O Administrador troca clicando no símbolo, em Editar indicadores.
  - **Segurança (SHE) é pré-requisito**, com uma **Meta em cada indicador**: PSIF com meta 0 (algum mês acima = Não classifica); TRI e indicadores novos da Segurança = média do trimestre igual ou menor que a meta (acima = Não classifica). A antiga "Meta TRI do site" virou a meta na linha do TRI.
  - **"?" ao lado do status Fora** (e do TRI acima da meta): mostra quanto o indicador precisa fechar no(s) próximo(s) mês(es) para entrar na meta, ou avisa que não dá mais. A antiga caixa amarela "Faltam X% para…" saiu.
- **Editar indicadores** (só Administrador): além de nomes, descrições, fórmulas, pesos e metas:
  - **▲▼** mudam a ordem dentro do bloco (o BPP anda com os 4 subitens juntos);
  - **✕** exclui o indicador (dois cliques; o BPP sai inteiro). Ele some da tela e da nota, mas os valores lançados ficam guardados; **Excluídos: ↺ nome**, no fim do bloco, traz de volta;
  - **+ Novo indicador**, no fim de cada bloco (Segurança, Eficiência e Processos), acrescenta um indicador com nome, descrição, fórmula, peso e meta;
  - **Restaurar padrão** volta textos, pesos e ordem de fábrica, sem apagar os indicadores criados nem trazer de volta os excluídos.
  - Tudo isso vale para todos os sites e fica guardado na configuração da PEL (sem SQL).
- **Escolher o site:** o Administrador (para preencher) e a Gestão (para ver) escolhem primeiro o site no campo **Site**, no topo da Calculadora, ou clicam no site na Visão geral. Sem site escolhido, os campos dos meses ficam travados. O Analista já abre no próprio site.
- **Sites e trimestre:** lista dos sites (Site, Cidade, Regional, Analistas) com **Excluir** (confirmação em dois cliques), que apaga também os lançamentos daquele site em todos os trimestres: use só para corrigir site criado errado.

### Como ligar (uma vez só, nesta ordem)

1. **Supabase → SQL Editor → New query:** colar o `sql/011_pel_login.sql` inteiro e clicar em **Run**. Rodar **antes** de subir os arquivos, senão o login mostra "Não foi possível carregar sua conta".
2. **Authentication → Sign In / Providers → Email:** ligar **Allow new users to sign up** e **desligar Confirm email**. O e-mail padrão do Supabase só entrega para quem é do time do projeto e no máximo 2 por hora; como toda conta nova precisa da sua liberação, a confirmação não é necessária.
3. **Authentication → URL Configuration:** em **Site URL**, o link oficial; em **Redirect URLs**, acrescentar também o link de teste.
4. Juntar os arquivos no ramo **teste**, entrar com a sua conta e conferir: todas as abas continuam aparecendo e o selo **Administrador** fica ao lado do seu e-mail.
5. Na aba **PEL**: preencher as metas (**Editar indicadores**). Liberar as contas do time na aba **Permissões**. Os sites entram sozinhos quando as pessoas criam a conta.

- **Esqueci minha senha** manda um e-mail, então só funciona para todos depois de ligar um SMTP próprio (Authentication → Emails → SMTP Settings; ex.: Brevo, gratuito). Sem isso, o Administrador pode excluir a conta em Authentication → Users para a pessoa criar de novo.

## Banco de dados (Supabase)

| Tabela | Criada em | Campos |
| --- | --- | --- |
| colaboradores | `sql/001_colaboradores.sql` (Fase 1), `sql/013_colaboradores_cpf.sql` e `sql/018_colaboradores_base_ssp53.sql` | id, matricula (única; **opcional** desde o 018, quem entrou pela Base SSP53 não tem), **user_ext**, **tipo** (DHL, Full, Diaristas), nome, setor (vazio por enquanto), status (Ativo/Desligado), criado_em, **cpf** (só os 11 números; não é único, a pessoa pode voltar com outra matrícula) |
| listas | `sql/002_gemba.sql` (Fase 2) | id, lista, item, ordem, ativo, criado_em. Não pode apagar (item removido fica com ativo = falso) |
| registros_gemba | `sql/002_gemba.sql` (Fase 2), `sql/009`, `sql/010`, `sql/014_gemba_conforme.sql` e `sql/015_gemba_editar.sql` | id, data, colaborador_id (**opcional** desde o 010: vazio = "Sem colaborador"), **resultado** (Desvio ou Conforme; antigos = Desvio), processo, motivo e acao (obrigatórios só no Desvio; vazios no Conforme), **editado_em** (última edição pelo lápis), observacao, criado_em, **grupo** (pessoas salvas juntas têm o mesmo; registros antigos têm um próprio) e **fotos** (lista de caminhos na pasta "gemba"). Uma linha por pessoa |
| treinamentos | `sql/003_cronograma.sql` e `sql/004_cronograma_status_carga.sql` (Fase 4) | id, data, hora, tema, **carga_minutos** (carga horária em minutos), **status** (Agendado/Realizado), **foto_caminho** e **lista_caminho** (onde estão os anexos; colunas do `sql/007_cronograma_anexos.sql`), criado_em. Pode ler, criar, alterar **só** carga, status e anexos, e excluir (só lançamento errado) |
| treinamento_participantes | `sql/003_cronograma.sql` (Fase 4) | id, treinamento_id (sai junto se o treino for excluído), colaborador_id (protege o colaborador de exclusão), criado_em. A mesma pessoa não entra duas vezes no mesmo treino |
| planos_acao | `sql/005_planos_acao.sql` (Fase 5) | id, o_que, por_que, onde, quem, quando (prazo), como, quanto, origem (Gemba/Torre de Aduana/Poka-Yoke), status (Não iniciada/Em andamento/Concluída), criado_em. O quê, Quem e Quando obrigatórios. Pode ler, criar, alterar e excluir (só lançamento errado) |
| pokayoke_erros | `sql/006_pokayoke.sql` (Fase 6) | id, data, usuario (login ext_...), tipo_erro, quantidade, chave_linha (data\|usuario\|tipo, única: impede duplicar), importado_em. Pode só ler e importar |
| pokayoke_treinos | `sql/006_pokayoke.sql` (Fase 6) | id, usuario, data, erros_tratados, criado_em. Um treino por usuário por dia. Pode ler, marcar e desmarcar |
| pokayoke_ranking e pokayoke_base (resumos) | `sql/006_pokayoke.sql` (Fase 6) | Cálculos prontos no banco (total e pendente por usuário e tipo; dias, datas e total da base), só leitura, com as mesmas regras de login |

- **LISTA_ERROS_POKAYOKE** fica na tabela listas (itens criados pelo `sql/006_pokayoke.sql`).
- RLS ligado em todas: só o usuário logado lê e grava. Visitante sem login não acessa nada. Desde o `sql/011_pel_login.sql`, as tabelas e pastas das abas antigas exigem também o papel **Administrador**; desde o `sql/017_permissoes_por_aba.sql`, exigem Administrador **ou** a aba liberada para a conta (Ver para ler, Editar para gravar).
- **Arquivos (Supabase Storage):** pasta **privada** `treinamentos` (criada pelo `sql/007_cronograma_anexos.sql`), só JPEG, PNG e PDF, até 10 MB. Cada treino tem sua subpasta (o número do treino). Só o usuário logado lê, envia e apaga. O plano gratuito do Supabase guarda 1 GB.
- Pasta **privada** `gemba` (criada pelo `sql/009_gemba_grupo_fotos.sql`), só JPEG e PNG, até 10 MB: fotos do Gemba, uma subpasta por grupo. Só o usuário logado lê, envia e apaga.
- Os scripts `sql/` são rodados à mão no Supabase (SQL Editor → New query → colar → Run), um por vez, em ordem.

## Onde cada coisa está

| Serviço | Para que serve |
| --- | --- |
| GitHub `rafaelmoreirasb/gestao-qualidade` (hoje **público**; pode virar privado em Settings → Change visibility) | Guarda o código. Ramo **main** = oficial; ramo **teste** = mudanças em teste |
| Supabase, projeto `gestao-qualidade` (São Paulo) | Login e banco de dados. Cadastro **ligado** desde a aba PEL (só e-mail @dhl.com aceito pelo app); toda conta nova fica Pendente até o Administrador liberar |
| Vercel, projeto `gestao-qualidade` | Publica o site: **main** → link oficial; **teste** → link de teste fixo (endereço com `git-teste`) |

## Arquivos

```text
index.html            página única: cabeçalho, menu, login e uma <section> por aba
logo.png              logo DHL
css/estilo.css        cores, fontes e componentes (menu, planilha, Gemba, Painel, Cronograma, Plano de ação, Poka-Yoke, Eficácia e impressão do calendário)
js/supabase.js        conexão com o Supabase, entrar, sair, criar conta, esqueci a senha, papel e abas de quem entrou (gqNivelAba, gqPodeEditar) (URL e chave pública no topo)
js/listas.js          leitura e acréscimo de itens nas LISTA_... (arquivo comum)
js/menu.js            troca de abas (cada conta só abre as abas liberadas; aba em Ver ganha o selo "Só ver")
js/planilha.js        leitura de .xlsx e .csv no navegador, sem biblioteca
js/painel.js          aba Painel (indicadores, mapa de calor único e mapa por colaborador)
js/gemba.js           aba Gemba (Desvio/Conforme, dia do Gemba, colaboradores opcionais em lista, várias pessoas por registro, fotos, tabela Todos os Gemba e edição pelo lápis)
js/cronograma.js      aba Cronograma (calendário, PDF, tela cheia, vários dias, busca, participantes, carga, status e anexos)
js/planoacao.js       aba Plano de ação (5W2H, alterar, status na linha, prazo, filtros e indicadores)
js/pokayoke.js        aba Poka-Yoke (importação acumulada, ranking, treinado hoje)
js/eficacia.js        aba Eficácia (acompanhamento de 30 dias dos treinos do Gemba e do Poka-Yoke; só lê o banco)
js/colaboradores.js   aba Colaboradores (lista, cadastro manual e atualização automática com a Base SSP53)
sql/001_colaboradores.sql          tabela colaboradores e regras de acesso
sql/002_gemba.sql                  tabelas listas e registros_gemba, itens iniciais e regras de acesso
sql/003_cronograma.sql             tabelas treinamentos e treinamento_participantes e regras de acesso
sql/004_cronograma_status_carga.sql colunas carga_minutos e status e permissão de alterá-las
sql/005_planos_acao.sql            tabela planos_acao e regras de acesso
sql/006_pokayoke.sql               LISTA_ERROS_POKAYOKE, tabelas pokayoke_erros e pokayoke_treinos, resumos e regras de acesso
sql/007_cronograma_anexos.sql      colunas de anexos em treinamentos, pasta privada "treinamentos" no Storage e regras de acesso
sql/009_gemba_grupo_fotos.sql      colunas grupo e fotos em registros_gemba, pasta privada "gemba" no Storage e regras de acesso (o 008 fica reservado para a Torre de Aduana)
sql/010_gemba_colaborador_opcional.sql   colaborador deixa de ser obrigatório em registros_gemba
sql/011_pel_login.sql              aba PEL e papéis: tabelas pel_perfis, pel_sites, pel_config e pel_lancamentos, regras por papel e tranca das outras abas (só Administrador)
sql/012_pel_site_no_cadastro.sql   site, cidade e regional vêm do cadastro; só o Administrador edita indicadores (desfazer: rodar o 011 de novo)
sql/013_colaboradores_cpf.sql      coluna cpf em colaboradores (11 números) e índice para a busca
sql/014_gemba_conforme.sql         coluna resultado (Desvio/Conforme) em registros_gemba; motivo e ação obrigatórios só no Desvio
sql/015_gemba_editar.sql           permissão de alterar registros_gemba, coluna editado_em e função gemba_editar_registro (edição tudo ou nada)
js/pel.js             aba Calculadora PEL (calculadora, Visão geral, Sites e trimestre)
js/permissoes.js      aba Permissões (papel e abas de cada conta; só Administrador)
faltantes.html        aba Faltante Aduana: a tela do painel (abre numa moldura dentro da aba)
js/faltantes.js       abre a moldura da aba Faltante Aduana
js/faltantes-regras.js regras de classificação R01–R06 (rodam na tela e no servidor)
api/faltantes.js      função do Vercel da aba Faltante Aduana (confere login e a aba: Ver consulta, Editar salva)
api/_lib/             núcleo (linha do tempo, regras, resumo, responsáveis), Google Sheets API e Supabase
sql/016_faltantes_cache.sql   tabela faltantes_cache (cache do painel; só o servidor acessa)
sql/017_permissoes_por_aba.sql  papel Usuário, campo abas em pel_perfis, mapa gq_tabela_abas, função gq_pode e regras por aba (troca a tranca "só Administrador")
sql/desfazer-017.sql          volta a tranca "só Administrador" do 011
sql/018_colaboradores_base_ssp53.sql  colunas user_ext e tipo em colaboradores, matrícula opcional e função colaboradores_atualizar_lote (atualização com a Base SSP53)
api/colaboradores.js  função do Vercel da aba Colaboradores: lê a aba Colaboradores da Base SSP53 (só Administrador ou Colaboradores em Editar)
vercel.json           tempo máximo da função e arquivo de regras junto dela
docs/faltante-aduana/ regras, rotina diária, decisões, contexto geral e importador da aba Faltante Aduana
css/pel.css           estilo da aba PEL (tudo dentro de #aba-pel) e das telas de cadastro
img/pel/              medalhas do PET (Não classifica, Bronze, Prata, Ouro, Platina)
LEIAME.md             este arquivo
CHANGELOG.md          histórico de mudanças
```

## Segurança

- Só a **chave pública** do Supabase fica no código (`js/supabase.js`). A chave secreta nunca entra no código.
- Desde a aba PEL, qualquer pessoa com e-mail @dhl.com cria a própria conta, mas ela nasce **Pendente** e não vê nada até o Administrador liberar. Cada conta só acessa as abas que o Administrador liberou na aba Permissões (Analista e Gestão também a PEL); o banco confere as mesmas regras, inclusive nas fotos e anexos.
- A foto da turma e a lista de presença ficam numa pasta **privada**: só abrem com login, por um link que vale 1 hora.
- Nada do app aparece sem login. Ao clicar em Sair, as listas, o Painel, o Cronograma, o Plano de ação, o Poka-Yoke e a Eficácia somem da tela.
- Dados de colaboradores: nome, User ext, CPF, tipo, setor, status e a matrícula antiga (o CPF entrou em 10/11/2026 e User ext e Tipo em 21/11/2026, a pedido). Lê a tabela de colaboradores o Administrador e quem tem Ver ou Editar numa aba que a usa (Painel, Gemba, Eficácia, Cronograma ou Colaboradores).
- **Aba PEL:** regras no próprio banco: analista lê e grava só o próprio site, Gestão lê todos sem alterar lançamentos nem indicadores, conta pendente, bloqueada ou Usuário não lê nada da PEL e só o Administrador muda papéis, abas e indicadores.

## Como mudar algo

1. Subir os arquivos no ramo **teste**. O jeito mais seguro é editar pelo **lápis** (apagar tudo e colar o arquivo novo) ou criar com **Add file → Create new file**, digitando o caminho (ex.: `js/painel.js`). Se houver arquivo `sql/` novo, rodar antes no Supabase.
   - Se usar Upload files, arraste as **pastas** (`css`, `js`, `sql`), não os arquivos soltos.
2. Conferir no **link de teste** com o roteiro de teste.
3. Depois de aprovado: GitHub → **Pull requests** → **New pull request** (base: `main`, compare: `teste`) → **Create pull request** → **Merge pull request**. Nunca apagar o ramo teste.
4. A Vercel publica o link oficial sozinha em cerca de 1 minuto.

Atenção: o banco (Supabase) é um só para o link de teste e o oficial. Dados criados no teste aparecem também no oficial (treinamentos, registros e ações de teste podem ser apagados pela lixeira; dados de teste do Poka-Yoke só pelo SQL Editor do Supabase).

## Proteção da Vercel

Os links de teste podem pedir login da Vercel (use "Continue with GitHub"). Mesmo sem essa proteção, nada do app aparece sem o login do Supabase.
