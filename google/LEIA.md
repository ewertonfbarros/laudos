# Versão online com o Google institucional

Plano completo: https://claude.ai/artifact/QzAB1477586p3zfPyL2FzN

Esta pasta guarda o código que roda no Google (Apps Script). Ela **não** faz parte do app:
o app de laudos continua igual e não usa nada daqui por enquanto.

## Etapa 0: teste de viabilidade

Objetivo: saber se o login do e-mail funcional funciona a partir do app no PC, no Android e no
iPhone, e se o script consegue gravar no Drive compartilhado. Nenhum laudo é enviado.

### 1. Drive compartilhado (PC, uns 2 minutos)
1. Entre em drive.google.com com o e-mail funcional.
2. À esquerda, **Drives compartilhados** → **Novo** → nome `Laudos (teste)`.
3. Dentro dele, **Novo** → **Pasta** → nome `teste`.
4. Abra a pasta `teste` e copie o código do endereço depois de `/folders/`
   (exemplo: em `.../folders/1AbCdEf...` o código é `1AbCdEf...`).

### 2. Script (PC, uns 5 minutos)
1. Entre em script.google.com com o e-mail funcional → **Novo projeto**.
2. Clique em "Projeto sem título" e dê o nome `Laudos - teste`.
3. No arquivo `Código.gs`, apague tudo e cole o conteúdo de `google/teste/Codigo.gs`.
4. Na linha `const PASTA_ID = 'COLE_AQUI_O_ID_DA_PASTA';`, troque o texto entre aspas pelo código copiado no passo 1.4.
5. Ao lado de **Arquivos**, clique em **+** → **HTML** → nome `Ponte` (sem .html). Apague tudo e cole o conteúdo de `google/teste/Ponte.html`.
6. Salve (ícone de disquete).
7. No alto, escolha a função `autorizar` e clique em **Executar**. O Google pede permissão para acessar o Drive: **Revisar permissões** → sua conta → **Permitir**. Embaixo deve aparecer "Pasta encontrada: teste".

### 3. Publicar (PC, 1 minuto)
1. **Implantar** → **Nova implantação** → engrenagem → **App da Web**.
2. Descrição: `teste`. **Executar como: Eu**. **Quem pode acessar: Qualquer pessoa em** (nome do domínio do Estado).
3. **Implantar** e copie o **URL do app da Web** (termina em `/exec`).

Se a opção "Qualquer pessoa em (domínio)" não aparecer, ou se o Google recusar a publicação,
anote a mensagem: é bloqueio da TI.

### 4. Testar em cada aparelho
No PC, no Android e no iPhone, com o navegador já conectado ao e-mail funcional:
1. Abra https://ewertonfbarros.github.io/laudos/teste-google.html
2. Cole o endereço `/exec` e toque em **Testar tudo**. Se o navegador bloquear o pop-up, permita e teste de novo.
3. Tire um print da tabela de resultados e mande no chat.

Se o navegador estiver conectado a mais de uma conta Google (pessoal e funcional), faça também o teste
numa janela anônima entrando só com a conta funcional: o Google às vezes usa a primeira conta conectada.

Para desfazer o teste: apague o projeto em script.google.com e o Drive compartilhado `Laudos (teste)`.
