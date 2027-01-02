# Versão online com o Google institucional

Plano completo: https://claude.ai/artifact/QzAB1477586p3zfPyL2FzN

Esta pasta guarda o código que roda no Google (Apps Script). O app conversa com ele pelo `nuvem.js`, quando o perito liga
a conta institucional em Configurações. Sem a conta ligada, o app funciona só no aparelho.

A etapa 0 (teste de login, dez/2026) foi concluída, e os arquivos de teste foram retirados.

## Etapa 1: servidor (`google/servidor/`)

O servidor guarda os laudos no Drive compartilhado e confere quem pede. Mudança no código do servidor só vale para o app
depois de publicada como **Nova versão** nas duas implantações (a do login e a do envio com chave).

Regras do servidor:
- só entram contas `@politec.mt.gov.br` (e, se a lista `PERITOS` for preenchida, só elas e os gestores);
- cada perito lê e grava só os seus laudos; o gestor (lista `GESTORES`) lê os de todos, mas não altera os de outro perito;
- quem grava é sempre o script, publicado como "Executar como: Eu"; o perito só lê as próprias pastas de Word/PDF e fotos (ver `Pastas.gs`, no fim);
- vale a versão mais nova do laudo; a versão substituída vai para a pasta `versoes`;
- laudo excluído vai para a pasta `lixeira`; passados 180 dias (`DIAS_LIXEIRA`), a limpeza diária o manda para a lixeira do Google, que o guarda por mais 30 dias;
- catálogo de textos único: só o gestor altera, e cada versão anterior fica guardada;
- dados pessoais de cada perito (nome, cargo, matrícula, órgão) num arquivo por perito;
- planilha "Laudos - índice e registro": aba `indice` (uma linha por laudo) e aba `registro` (quem fez o quê e quando).
  Também anota quando um gestor baixa (`ler`) ou abre no painel (`abrir`) o laudo de outro perito.

Como instalar (o Claude pode fazer no navegador do PC; só a tela de permissão do Google precisa de você):
1. Drive compartilhado novo `Laudos` (separado do de teste). Deixe como participantes só você
   (e, mais tarde, o e-mail do setor). Os outros peritos **não** entram nele.
2. Projeto novo em script.google.com: `Laudos - servidor`. Cole `servidor/Codigo.gs` em `Código.gs`
   e crie o arquivo HTML `Ponte` com `servidor/Ponte.html`.
3. Em `PASTA_RAIZ_ID`, o código do Drive compartilhado `Laudos` (o trecho do endereço depois de `/folders/`).
   Em `GESTORES`, coloque os e-mails funcionais dos gestores (só no editor, nunca neste repositório).
4. Escolha a função `configurar` e clique em **Executar** (autorize na primeira vez). Ela cria as pastas
   `laudos`, `versoes`, `lixeira`, `config` e a planilha.
5. **Implantar** → **Nova implantação** → **App da Web**: Executar como **Eu**; Quem pode acessar:
   **Qualquer pessoa em MTI** (é a organização do Google do Estado). Guarde o endereço `/exec`.

Ao mudar o código depois: **Implantar** → **Gerenciar implantações** → editar (lápis) → Versão: **Nova versão**.
Assim o endereço `/exec` continua o mesmo.

## Etapa 2: conta institucional no app (`nuvem.js`)

Configurações → **Conta institucional (Google do Estado)** → **Ligar e entrar**. Começa desligada.
- Ao ligar, o app copia os laudos do aparelho para o Drive da instituição (pergunta antes) e, daí em diante,
  envia cada laudo salvo. Laudo excluído no aparelho vai para a lixeira do Drive (não é apagado).
- Sem internet, os envios ficam pendentes e saem quando a conexão volta. A barra de status mostra a situação.
- Se o navegador não deixar a conexão automática (moldura oculta), aparece **Entrar pela janela do Google**.
- O endereço do servidor fica em `URL_SERVIDOR`, no topo de `nuvem.js`. Se o servidor for reimplantado como
  "Nova versão" da mesma implantação, o endereço não muda.

## Etapa 3: sincronização nos dois sentidos

Com a conta ligada em mais de um aparelho, os laudos do mesmo perito aparecem em todos.
- O app procura novidades ao abrir, ao voltar para a tela do app, quando a internet volta e a cada 2 minutos.
  No computador e no Android, com o app em uso (toque, mouse ou teclado nos últimos 10 minutos), também a cada 15 segundos.
- O envio sai 3 segundos depois da última alteração, ou na hora em que o perito sai do app ou bloqueia a tela.
- Se a conexão automática com o Google falhar (login vencido no navegador), o app tenta de novo ao voltar para a tela e a cada 2 minutos.
- Primeiro envia o que mudou no aparelho; depois traz o que mudou em outro aparelho.
- Vale a versão mais nova; a que perde fica guardada no Drive (pasta `versoes`).
- O laudo aberto não é trocado enquanto o perito digita (espera 15 segundos sem digitação).
- Laudo excluído num aparelho sai dos outros; a cópia continua na lixeira do Drive.
- O gestor recebe no aparelho só os próprios laudos (ver os de todos é a etapa 8).

## Etapa 4: fotos como arquivos separados

- Ao enviar um laudo, cada foto vai como arquivo próprio para `fotos/<perito>` no Drive (nome = impressão digital
  SHA-256 do conteúdo). No laudo guardado no Drive, a foto fica só como a referência `@foto:<código>`.
- A mesma foto não é enviada duas vezes. Ao receber um laudo, o app reaproveita as fotos que já tem e baixa só as que faltam.
- O aparelho continua guardando o laudo com as fotos dentro, para abrir e gerar o Word sem internet.
- Laudos enviados antes desta etapa (com as fotos dentro) continuam funcionando; passam ao formato novo quando forem salvos de novo.
- O servidor precisa estar atualizado ANTES do app (funções `fotosFaltando`, `fotoSalvar`, `fotoLer`).

## Etapa 5: Word/PDF no Drive

- Com a conta institucional ligada, cada Word/PDF entregue (Salvar, Compartilhar, vários laudos de uma vez) também vai
  para `documentos/<perito>` no Drive. Se já existir um arquivo com o mesmo nome, o anterior vai para `versoes/<perito>`.
- Sem internet, o arquivo espera numa fila no aparelho e sobe quando a conexão voltar.
- A antiga opção de enviar ao Google Drive pessoal (ID do cliente OAuth) foi retirada do app em 17/12/2026: o envio oficial é só pela conta institucional.

## Etapa 7: dados pessoais do perito

- Nome, cargo, matrícula, tratamento (Perito/Perita), cabeçalho, endereço, rodapé, cor e brasão ficam no Drive
  (`config/pessoal/<e-mail>.json`).
- Ao ligar a conta num aparelho novo (sem nome configurado), o app já fica configurado. Se o aparelho já tiver dados
  diferentes, o app pergunta quais usar.
- Ao clicar em "Salvar configurações", os dados vão para o Drive; os outros aparelhos do perito recebem a mudança
  na sincronização (verificação a cada 30 minutos, no máximo).
- O config-local.js continua funcionando (vale como ponto de partida no computador).

## iPhone e iPad: entrar com um toque

No iPhone (testado em 17/12/2026) o navegador bloqueia a conexão automática escondida com o Google; só a janela do Google funciona.
Por isso, quando a conexão automática falha, aparece no topo do app o botão **Entrar no Google**. Basta tocar nele e escolher o
e-mail funcional na janela que abre. Enquanto o app estiver aberto, essa janela fica aberta e os laudos continuam indo e vindo
sem novos toques. Ao abrir o app de novo, toca-se outra vez. Os laudos são sempre salvos no aparelho, mesmo antes de entrar.

## Etapa 6: catálogo da equipe

- **Gestor:** em Configurações → Conta institucional, botão **Publicar o catálogo deste aparelho para a equipe**.
  Vão: substâncias, protocolos de exame, textos fixos (diretoria, natureza, destino, balança, espectrômetro, sigla do lacre)
  e listas (delegados e cargos, delegacias, municípios, balanças, espectrômetros, siglas).
  Não vão: nome, cargo, matrícula, tratamento, cabeçalho, rodapé, cor, brasão, modelos rápidos, preferências.
  Cada publicação é uma versão nova; a anterior fica em `versoes/_catalogo` no Drive.
- **Perito:** quando sai uma versão nova, o app **pergunta** se deve aplicar (não pergunta enquanto o perito digita).
  Ao aplicar: textos fixos, substâncias e protocolos da equipe substituem os do aparelho; substâncias e protocolos que só o
  perito cadastrou continuam; as listas são somadas. Se o perito disser que não, o botão **Aplicar o catálogo da equipe**
  fica em Configurações. Depois de aplicar, o perito pode ajustar os textos só para ele, como sempre.

## Etapa 8: painel do gestor

Só para os gestores (constante `GESTORES` do servidor). Em Configurações → Conta institucional, botão **Laudos da equipe**:
- lista os laudos de todos os peritos (somente leitura), com filtro por perito, período e busca;
- **Ver** mostra o texto do laudo com as fotos (montado com o catálogo e o cabeçalho deste aparelho; o documento oficial é o
  Word/PDF que o perito gerou, na pasta `documentos` do Drive);
- **Estatísticas da equipe** abre as estatísticas com os laudos de todos os peritos (inclui "Por perito" e o CSV consolidado).
Do Drive vem só um **resumo** de cada laudo (ver abaixo), e a cada abertura só o que mudou. O laudo completo é baixado ao tocar em
**Ver** e fica no aparelho, sem as fotos, para abrir de novo sem internet. Ao desligar a conta institucional, resumos e laudos da
equipe são apagados do aparelho. Nenhum laudo de outro perito pode ser alterado pelo gestor.

### Resumo por laudo (aba `resumos`)

- Guarda cópia dos campos que a lista, a busca, as estatísticas e o CSV usam: datas, município, perito, números, lacres, nomes
  dos envolvidos (para a busca), substâncias, resultados, massas e exames. Sem histórico, descrições, embalagens nem fotos.
- O servidor não faz conta nenhuma. Quem calcula é o app (`estatisticas.js`), com as mesmas regras de sempre: uma mudança de
  regra vale para todos os laudos, sem refazer os resumos.
- É gravado junto com o laudo (`salvar`). O que faltar é feito quando o painel pede (`resumos`, só para gestores).
- **Se o painel passar a usar outro campo do laudo:** incluir em `RESUMO_CASO`, `RESUMO_MATERIAL` ou `RESUMO_ALIQUOTA`, aumentar
  `RESUMO_V` e publicar. Servidor e aparelhos refazem os resumos sozinhos.
- **Ao publicar esta versão:** nova versão nas duas implantações e, no editor, executar `gerarResumos` uma vez (faz o resumo dos
  laudos que já estão no Drive). A ordem entre app e servidor não importa: com servidor anterior, o app baixa cada laudo, como antes.

## Painel do gestor: situação dos aparelhos

Cada aparelho com a conta ligada informa ao servidor (ação `pulso`, no máximo a cada 30 min ou quando muda) quantos laudos e
arquivos aguardam envio, o último envio e o último erro. Fica na aba `aparelhos` da planilha "Laudos - índice e registro"
(criada sozinha). No painel **Laudos da equipe**, o gestor vê no topo "⚠ N aparelho(s) precisam de atenção" quando há:
erro no envio, itens sem enviar com o aparelho sem contato há mais de 1 dia, envios presos há mais de 1 dia, ou aparelho
sem contato há mais de 7 dias (regime de plantão). Exige o servidor publicado com as ações `pulso` e `aparelhosListar`.

## Lista de autorizados e pedido de acesso

Só entram no app online as contas autorizadas. Gestores (`GESTORES`) e `PERITOS` do editor entram sempre; as demais ficam na aba **autorizados** da planilha (e-mail, nome, situação, pedido em, decidido em, decidido por), mantida pelo gestor no app.

- Conta do domínio fora da lista: ao tocar em **Ligar e entrar**, o app mostra **Acesso não autorizado** e o botão **Pedir acesso**. Nada é ligado nem enviado ao Drive.
- O pedido aparece para o gestor em Configurações → Conta institucional → **Laudos da equipe**, no bloco "Acesso ao app", com **Aprovar** e **Recusar**. O botão "Laudos da equipe" mostra quantos pedidos aguardam.
- O gestor também pode **Incluir** um e-mail @politec.mt.gov.br direto e **Remover** o acesso. Quem é removido para de enviar e receber; os laudos dessa conta continuam no Drive e no aparelho, aguardando envio, e o app mostra o botão **Pedir acesso**.
- A situação de cada conta fica 2 minutos em cache no servidor: uma aprovação pode levar até 2 minutos para valer.
- Servidor publicado com esta função: implantação **Versão 6**.

## Envio em partes e novas tentativas (conexão instável, ex.: iPhone)

No iPhone, a janela do Google fica numa aba em segundo plano e a conexão pode cair no meio de um envio grande
(erro "NetworkError: Falha na conexão devido a HTTP 0").

- Fotos e Word/PDF maiores que 256 KB vão em partes (ação `parteSalvar`); o servidor junta as partes (guardadas 6 horas
  no cache) em `fotoSalvar`/`documentoSalvar`. Servidor sem `parteSalvar`: o app manda inteiro, como antes.
- Cada pedido que cai por falha de rede é repetido mais 2 vezes (após 3 s e 8 s).
- Um laudo ou arquivo que falha não segura os outros: o app segue para o próximo e tenta o que falhou a cada 2 minutos.
  Depois de 3 laudos seguidos com a conexão caindo, para e tenta de novo mais tarde.
- A barra de status e Configurações → Conta institucional mostram quantos itens (laudos e Word/PDF) aguardam e o último erro.
- Exige publicar o `Codigo.gs` atualizado como **Nova versão** da mesma implantação (preservando `PASTA_RAIZ_ID`, `GESTORES` e `PERITOS` do editor).

## iPhone: a janela do Google envia o lote (Versão 9)

No iPhone a janela do Google fica por cima do app e o iPhone congela o app que está embaixo; o envio feito pelo app parava no meio.
Quando a moldura não funciona (iPhone), o app deixa pronto um "lote" com tudo o que aguarda envio (até ~40 MB por vez) e, ao tocar
em "Entrar no Google", entrega o lote à janela (`Ponte.html`), que envia um item por vez enquanto está na tela, mostra
"Enviando laudo X de N…", repete 2 vezes o que falhar e no fim avisa (no app instalado, a janela fecha sozinha).
A ponte avisa `versao: 9` ao conectar; com ponte antiga, o app envia como antes.

**Versão 10:** sem limite por toque. Fotos e Word/PDF vão para a janela como arquivo (Blob) e viram texto só na hora de enviar, um de cada vez; um único "Entrar no Google" envia tudo o que está pendente. Se a tela do iPhone apagar sozinha, o envio pausa (na primeira vez, bloqueio automático em "Nunca").

## Limpeza da lixeira (180 dias)

Laudo excluído fica na pasta `lixeira/<perito>` do Drive compartilhado por 180 dias (constante `DIAS_LIXEIRA`,
contados da exclusão). Depois disso, a função `limparLixeira` manda o arquivo para a lixeira do Google, que ainda
o guarda por 30 dias antes de apagar de vez (dá para restaurar por lá nesse período).
- Roda sozinha seis vezes por madrugada (perto de 0h30, 1h30 … 5h30, lista `HORAS_LIMPEZA`), depois de instalar os gatilhos:
  no editor, escolha a função `instalarLimpeza` e clique em **Executar** (rodar de novo troca os gatilhos, não duplica).
- Junto com o laudo vão as versões antigas dele (pasta `versoes`) e as fotos que nenhum outro laudo do mesmo perito usa ou
  já usou. Word e PDF não são apagados. A aba `usoFotos` guarda quais fotos cada laudo usa; só a limpeza escreve nela.
- Se não der para conferir as fotos dos outros laudos, nada sai naquela rodada, e o motivo fica na aba `registro`.
- Cada laudo enviado à lixeira do Google fica anotado na aba `registro` ("limpeza automática").
- O índice continua dizendo que o laudo foi excluído, para os aparelhos não o trazerem de volta.
- Se um laudo excluído voltar a ser salvo depois (editado em outro aparelho), o servidor cria um arquivo novo.

## Cópias antigas: uma por dia

Cada envio guarda em `versoes/<perito>` o laudo como estava antes. A mesma limpeza da madrugada (`limparLixeira`, sem gatilho
próprio) deixa, dos dias que já passaram, só a última cópia de cada dia de cada laudo; as outras vão para a lixeira do Google.
- Não saem: as cópias do dia, as `-recebida` (alteração que não valeu, em conflito entre aparelhos) e o Word/PDF substituído.
- O total por perito fica na aba `registro`. O que não der tempo numa rodada (5 min) continua na seguinte.
- Ao mudar o código, basta salvar no editor: os gatilhos usam o código salvo, sem publicar versão nova. Se mudar `HORAS_LIMPEZA`,
  rode `instalarLimpeza` de novo.

## iPhone: chave por aparelho, só envia (Versão 12)

O iPhone não mantém a conexão com o Google. Com a chave, o perito entra uma vez e depois os laudos, fotos e Word/PDF sobem
sem novo login, com o app aberto.
- **Como nasce:** o app sorteia a chave (256 bits). Quando o perito entra pela janela do Google, a janela registra o aparelho
  (ação `chaveRegistrar`). Na planilha, aba `chaves`, fica só a impressão digital (SHA-256), nunca a chave.
- **Como envia:** o app chama `doPost` numa **segunda implantação** do mesmo projeto, com acesso "Qualquer pessoa". O pedido vai
  como `text/plain` e sem cookies. Aberta sem conta do domínio, essa implantação não mostra a ponte.
- **O que a chave faz:** só as ações de `ACOES_CHAVE_` (salvar laudo, fotos, Word/PDF e situação do aparelho). Não lista, não lê
  e não exclui. No registro, o que entrou por ela aparece com "(chave)" depois do nome do aparelho.
- **O que ainda pede login:** trazer laudos de outros aparelhos e mandar exclusões. O botão do topo vira **Receber do Drive**.
- **Cancelar:** Laudos da equipe → "Aparelhos que enviam sem login" → **Cancelar chave**. Desligar a conta no aparelho também
  cancela, e remover o acesso do perito bloqueia as chaves dele. Para voltar a enviar, é preciso entrar no Google de novo.
- **Risco:** quem copiar a chave de um aparelho consegue enviar laudos em nome do perito até ela ser cancelada (a versão
  anterior de um laudo substituído fica em `versoes`). Não consegue ler nada.

Como publicar:
1. Atualizar `Codigo.gs` e `Ponte.html` e publicar **Nova versão** na implantação atual (a da MTI), sem mudar o acesso dela.
2. **Implantar** → **Nova implantação** → **App da Web**: Executar como **Eu**; Quem pode acessar: **Qualquer pessoa**.
3. Colar o endereço dessa segunda implantação em `URL_ENVIO`, no topo de `nuvem.js`. Com `URL_ENVIO` vazio o recurso fica desligado.

Publicado em 22/12/2026 (Versão 12 na implantação da MTI; a segunda implantação saiu como Versão 13, com o mesmo código).

Ao mudar o servidor depois, publicar a nova versão **nas duas** implantações. Para desligar tudo de uma vez: arquivar a segunda.

## Cada perito lê as próprias pastas no Drive (`servidor/Pastas.gs`)

Cada perito autorizado abre no Drive funcional, como **Leitor** (pode abrir e baixar, não pode alterar), as pastas dele que já
existem no Drive `Laudos`: `documentos/<e-mail>` (Word/PDF, só depois de gerado no app) e `fotos/<e-mail>`. Nada é copiado.
- **Fotos:** o nome passa a ser `<número do laudo> - Foto 01 (lacre).jpg`. O código (hash) que o app usa fica na propriedade
  `hash` do arquivo, e o servidor procura pelos dois (`acharFotos_`). Não volte o servidor para uma versão anterior a esta: ela
  procura só pelo nome antigo e não acharia as fotos.
- **Atualização:** o gatilho `atualizarPastas` roda a cada 10 minutos. Não depende do envio do app e não o atrasa. Erros aparecem na
  aba `registro`, com a ação `pastas`. **Quem perde o acesso ao app** perde a leitura das pastas em até 10 minutos.
- **Quem lê:** constante `PASTAS_PARA` no editor: `[]` ninguém, e-mails para teste, `['*']` todos os autorizados.
  Os e-mails do teste ficam só no editor, porque este repositório é público.
- **Configurações do Drive `Laudos`** (função `abrirDriveLaudos`): não participantes podem acessar só o que for compartilhado com
  eles, Leitor pode baixar, e ninguém de fora da organização acessa.

Como instalar (no editor do projeto `Laudos - servidor`):
1. **Serviços** → **+** → **Drive API** (v3, nome `Drive`) → Adicionar.
2. Atualize `Código.gs` e crie o arquivo de script `Pastas` com `servidor/Pastas.gs`.
3. Publique **Nova versão nas duas implantações**. Isso vem antes do passo 5: o servidor antigo não acha foto renomeada.
4. Execute `abrirDriveLaudos` e confira no registro quem tem acesso a quê.
5. Preencha `PASTAS_PARA` e execute `atualizarPastas`. Depois `conferirFotos`: deve dizer "faltam 0" para cada perito.
6. Execute `instalarPastas` para ligar a atualização automática. Para desligar: `desinstalarPastas`.
