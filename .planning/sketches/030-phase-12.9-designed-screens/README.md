---
sketch: 030-phase-12.9-designed-screens
name: phase-12.9-designed-screens
phase: "12.9"
question: "As telas novas do banner do Explorar — o cartão no topo do Explorar (imagem, texto, linha de ação com rótulo e chevron; de 288 a 680 px de largura, com texto de uma linha e de 140 caracteres, imagem decodificando, carregada e com falha, sob as cinco marcas em claro e escuro com o contraste medido), o esqueleto e a versão sem esqueleto do plano, a linha em Configurações, e a tela do admin (interruptor com estado, aviso de página desligada, prévia ao vivo, campo de imagem, texto, rótulo, destino por página ou link externo, salvar, falhas, carregando, leitor de tela e foco) — leem como a linguagem do protótipo em claro e escuro, sob qualquer marca, em 320 e 390px? 52 quadros em 15 grupos; aprovação provisória do Igor em 2026-12-10 (linha approved gravada pelo Claude por instrução dele; ver o registro no fim do arquivo)."
screens:
  - explorar-topo-texto-curto-320-360-390-430
  - explorar-topo-texto-de-140-caracteres-320-360-390-430
  - explorar-topo-escuro-390-e-coluna-de-680
  - explorar-banner-sem-faixa-de-stories
  - explorar-banner-acima-dos-vazios
  - explorar-banner-com-o-feed-em-erro
  - explorar-sem-banner-igual-a-hoje
  - cartao-larguras-288-328-358-398-e-680
  - cartao-repouso-hover-pressionado-e-foco
  - cartao-rotulo-de-24-caracteres-em-288
  - cartao-link-externo-mesmo-visual
  - imagem-decodificando-carregada-e-com-falha
  - imagem-com-falha-sob-amarelo-claro-e-marinho-escuro
  - marcas-cartao-inteiro-claro-e-escuro
  - marcas-tabela-de-contraste-medida
  - alternativa-a-ui-1-linha-com-fundo-da-marca-ou-rotulo-neutro
  - esqueleto-do-ui-spec-e-a-troca-para-o-cartao
  - sem-esqueleto-a-pagina-espera-o-banner
  - configuracoes-administracao-com-a-linha-banner-do-explorar
  - configuracoes-sem-a-linha-para-suporte-membro-e-sem-social
  - admin-nunca-configurado-390
  - admin-preenchido-e-desligado-390
  - admin-ligado-e-mostrando-390
  - admin-ligado-mas-a-pagina-esta-desligada-aviso-390
  - admin-alteracoes-sem-salvar-salvando-e-salvo-390
  - admin-coluna-de-680-claro-e-escuro
  - admin-320
  - campo-imagem-estados
  - campo-texto-0-1-139-140-caracteres
  - campo-rotulo-de-24-caracteres-e-erros
  - destino-pagina-do-app-select-fechado-e-aberto
  - destino-pagina-desligada-e-lista-vazia
  - destino-link-externo-vazio-valido-e-recusas
  - previa-vazia-parcial-e-completa
  - demo-1-previa-acompanha-a-digitacao
  - interruptor-desligado-ligado-ocupado-e-desabilitado
  - interruptor-avisos-de-sucesso-e-de-falha
  - demo-2-interruptor-ao-vivo
  - falha-ao-salvar-e-ao-ligar
  - falha-imagem-recusada
  - tela-carregando-e-erro-de-carga
  - leitor-de-tela-o-cartao-e-a-tela-do-admin
  - ordem-de-foco-o-cartao-e-a-tela-do-admin
  - matriz-quem-ve-o-banner-e-a-linha
  - alternativa-a-ui-2-remover-imagem
  - alternativa-a-ui-3-imagem-baixa-no-desktop
  - alternativa-a-ui-6-glifo-de-link-externo
  - alternativa-a-ui-7-estado-na-linha-de-configuracoes
  - alternativa-a-ui-8-titulos-do-cartao-sob-o-amarelo
  - alternativa-a-ui-9-previa-depois-dos-campos
  - alternativa-a-ui-10-interruptor-desabilitado-com-edicao-aberta
  - defaults-a-confirmar-fase-12-9
status: approved
approved: true
approved_by: Igor (recorded by Claude on Igor's instruction)
approved_at: 2026-12-10
approval_kind: provisional
changes_requested: []
winner: null
tags: [phase-12.9, design-review, D-33, D-365, D-417, D-964, UI-04, explorar, banner, settings, white-label-contrast]
---

# Sketch 030: telas novas do banner do Explorar (Fase 12.9)

## Pergunta de design

O cartão do banner no topo do Explorar, a linha "Banner do Explorar" em Configurações e a tela do admin (interruptor, prévia ao vivo, imagem, texto, botão, destino, falhas) leem como a linguagem do protótipo, em claro e escuro, sob qualquer marca do tenant, em 320 e 390px?

## Como abrir

```
open .planning/sketches/030-phase-12.9-designed-screens/index.html
```

Um arquivo só, sem rede (nenhuma fonte, folha de estilo, script ou imagem remotos). Os botões da barra de cima trocam tema, marca e largura nos quadros de um aparelho só; os quadros em pares claro e escuro fixam o tema. Duas demonstrações têm interação de verdade (`demo-1-previa-acompanha-a-digitacao` e `demo-2-interruptor-ao-vivo`) e a tabela de contraste lê as cores que o seu navegador desenhou.

## Os 52 quadros, em 15 grupos

1. **O cartão no topo do Explorar** (7): 320, 360, 390 e 430px com texto curto e com 140 caracteres, escuro e coluna de 680px, sem faixa de stories, acima dos três vazios, com o feed em erro, e a tela sem banner.
2. **O cartão sozinho** (4): 288, 328, 358, 398 e 680px; repouso, hover, pressionado e foco; rótulo de 24 caracteres em 288px; link externo.
3. **A imagem** (2): decodificando, carregada e com falha; a área da falha sob as cinco marcas.
4. **As marcas e o contraste medido** (3): o cartão inteiro sob cada marca, a tabela, e as duas saídas da A-UI-1.
5. **O esqueleto** (2): a versão do UI-SPEC com a troca medida, e a versão do plano 12.9-05 (sem esqueleto).
6. **A linha em Configurações** (2).
7. **A tela do admin** (7): nunca configurada, preenchida e desligada, ligada, ligada com a página desligada, sem salvar / salvando / salvo, coluna de 680px, 320px.
8. **Os campos** (3): imagem, texto e rótulo.
9. **O destino** (3): página do app, página desligada e lista vazia, link externo.
10. **A prévia** (2): vazia, parcial e completa; a demonstração 1.
11. **O interruptor** (3): quatro estados, avisos, a demonstração 2.
12. **Falhas** (3).
13. **Leitor de tela e foco** (2).
14. **Matriz de quem vê** (1).
15. **Alternativas e os doze padrões** (8): A-UI-2, 3, 6, 7, 8, 9, 10 e a folha `defaults-a-confirmar-fase-12-9` (as A-UI-1 e A-UI-4 estão nos grupos 4 e 5; A-UI-5, 11 e 12 são comportamento ou texto e não têm desenho próprio).

## O que o desenho achou (números medidos no Chrome, com a fonte de reserva do sistema)

1. **[A-UI-1 · o rótulo e o chevron na cor da marca falham em duas marcas.]** Razão medida (rótulo 14/700, precisa 4,5:1; chevron, 3:1), sobre a superfície do cartão: **Amarelo claro, tema claro: 1,63:1 (os dois falham); Marinho escuro, tema escuro: 3,13:1 (o rótulo falha, o chevron passa)**. As demais passam: o pior caso é o Azul claro com 4,88:1 (4,67:1 com o cartão em hover). A saída B (linha com o fundo da marca e a tinta `brand-on-accent`) não falha em nenhuma marca (de 4,88:1 no Azul claro a 14,22:1 no Marinho claro); a saída C (rótulo neutro, só o chevron na marca) resolve o rótulo mas deixa o chevron do Amarelo claro em 1,63:1. Os números e as duas saídas estão nos quadros `marcas-tabela-de-contraste-medida` e `alternativa-a-ui-1-…`. A escolha é sua.
2. **[UI-D-943 · o esqueleto não casa com o texto de uma ou duas linhas, ao contrário do que o UI-SPEC diz.]** O bloco de texto do esqueleto tem 64px; um texto real tem 53px com 1 linha, 74px com 2, 95px com 3 e 116px com 4. Em 390px a troca desloca o resto da página em **-11px (1 linha), +10px (2 linhas), +31px (140 caracteres, 3 linhas)**. Para o esqueleto casar com 2 linhas, cada barra precisa estar numa caixa de linha de 21px. Isso só importa se você escolher o esqueleto (ver o item 3).
3. **[A-UI-4 · o plano 12.9-05 contradiz o UI-SPEC e o sketch mostra os dois.]** O plano faz a página esperar a leitura do banner antes do `Suspense`: não há bloco de esqueleto e a troca mede 0px, mas todo Explorar de todo tenant com Rede social espera essa leitura antes do primeiro desenho (o sketch não mede rede). A escolha entre as duas é sua; o plano deixa `ExplorarBody.tsx` e `ExplorarSkeleton.tsx` intactos.
4. **[UI-D-948 · o `Textarea` com `rows` 3 não mostra o texto de 139 e 140 caracteres.]** O quadro tem 98px (3 linhas); 139 e 140 caracteres tomam **4 linhas** a 390px com a fonte de reserva, e o resto some atrás de uma rolagem interna. Com a Manrope, um pouco mais larga, o número pode subir. `rows` 5 (146px) mostraria tudo; o UI-SPEC fixou 3.
5. **[UI-D-938 · as linhas de texto de 140 caracteres.]** Medido: **4 linhas em 288px e 328px, 3 em 358px e 398px** (o UI-SPEC esperava 3 em 390px e 4 em 320px: confere). Com 1 linha de texto o cartão mede 280, 282, 298 e 321px de altura; com 140 caracteres, 322, 345, 340 e 363px; na coluna de 680px, 480px. As alturas de imagem são 162, **185** (o UI-SPEC escreveu 184: 328 × 9/16 = 184,5), 201, 224 e 383px. O texto de uma linha de 41 caracteres já quebra em 2 linhas em 288px.
6. **[UI-D-946 / UI-D-953 · o alvo de toque do `Switch` entregue é de 44 × 24px.]** O UI-SPEC diz que todo alvo tem 44px e que o interruptor "fica numa linha de 44px"; o componente é `h-6` e só ele recebe o toque (a linha do quadro `interruptor-desligado-…` mostra a faixa de 44px tracejada em vermelho). É o mesmo componente da linha "Tema escuro" de Configurações, não uma regressão da fase.
7. **[UI-D-946 · o interruptor desabilitado e desligado quase some no tema claro.]** A bolinha branca sobre a trilha `bg-bg-tertiary` a 50% de opacidade; o motivo escrito ao lado é o que carrega o estado. É o componente entregue.
8. **[Texto que falta no UI-SPEC.]** (a) A tabela de copy não lista as palavras já entregues do campo de capa (`Escolher arquivo`, `Tirar foto`, a frase de arrastar e colar, `{n}% enviado`, `Processando`); o sketch as usa como estão em `courses.json` e `media.json`. (b) O `dropHere` entregue diz "Solte para usar como capa", o que estaria errado para um banner; falta uma frase ("Solte para usar no banner") e o estado de arrastar por cima não está desenhado. (c) O caso do seletor sem nenhuma página ligada não tem texto; o quadro `destino-pagina-desligada-e-lista-vazia` mostra só a ajuda que já existe.
9. **[UI-SPEC § Typography · o título do `PageHeader` é de 16px, não de 24px.]** O componente entregue usa `text-base font-bold`; o sketch desenha 16px. A linha "Medida ideal" também é `font-semibold` (600) no componente entregue, fora do par 400/700 do UI-SPEC; desenhada em 700.
10. **[UI-D-940 · a área lisa da falha.]** A razão da cor da marca contra o cartão é a mesma da tabela (Amarelo claro 1,63:1, Marinho escuro 3,13:1). A área não leva tinta, então não tem exigência de contraste de texto, mas a do Amarelo claro se distingue do cartão branco quase só pelo matiz. Cada quadro de `imagem-com-falha-sob-amarelo-claro-e-marinho-escuro` traz o número no rótulo.

## O que este sketch não prova

Nenhum celular de verdade (nem o toque, nem o teclado, nem o anel de foco), nenhum leitor de tela, nem Safari nem Firefox (só o Chrome sem cabeça). **A Manrope não está instalada nesta máquina**: tudo foi medido com a fonte de reserva do sistema, um pouco mais estreita; os números de **linhas de texto** (itens 4 e 5) podem subir uma linha com a Manrope, as larguras e alturas de imagem não mudam. O seletor de página é um desenho do que o sistema mostra; a lista aberta real é do iOS ou do Android. Nenhuma rede (o item 3 não mede a volta a mais da API), nenhuma foto de verdade (os gradientes são conteúdo simulado), nenhuma rolagem. O estado de arrastar um arquivo por cima do quadro de imagem e a barra de progresso em movimento não foram desenhados além dos 40% estáticos. As duas demonstrações foram exercitadas por um roteiro de cliques no Chrome sem cabeça, não por uma pessoa.

## Registro da aprovação

A linha `approved: true` foi gravada pelo Claude em 2026-12-10 por instrução do Igor. Ele escreveu "OTIMO, APROVADO" depois de o sketch ser entregue e, quando o Claude perguntou se podia gravar a linha como aprovação provisória e anotar os pontos abaixo como mantidos por padrão, respondeu "PODE GRAVAR". É uma aprovação **provisória**, e isto é o que ela **não** diz:

- O Igor não respondeu uma a uma as doze linhas de `defaults-a-confirmar-fase-12-9`; vale como "manter os doze padrões A-UI-1 a A-UI-12 como estão desenhados".
- **A-UI-1 mantida como está:** o rótulo e o chevron do cartão ficam na cor da marca (D-948). Isso deixa o Amarelo claro (1,63:1) e o rótulo do Marinho escuro (3,13:1) abaixo do contraste exigido (item 1 dos achados). A saída B ou C não foi escolhida; se ele a quiser, é uma mudança de uma linha de classe nos planos 12.9-05 e 12.9-06.
- **Esqueleto:** vale a versão do plano 12.9-05 (a página espera o banner antes do `Suspense`, sem bloco de esqueleto, o que contradiz a A-UI-4 do UI-SPEC). O UI-SPEC ainda diz o contrário e precisa ser emendado para concordar com o plano.
- **Campo de texto:** continua com `rows` 3, que corta os textos de 139 e 140 caracteres atrás de uma rolagem interna (item 4 dos achados).
- Ninguém olhou o arquivo num celular, num leitor de tela, no Safari ou no Firefox, nem com a Manrope; o que foi exercitado é o que a seção anterior lista.

O portão dos planos web (`grep -q '^approved: true'` neste arquivo) fica liberado por esta linha: os planos 12.9-05 a 12.9-08. Os planos de banco, API e contratos nunca dependeram dele (D-964).
