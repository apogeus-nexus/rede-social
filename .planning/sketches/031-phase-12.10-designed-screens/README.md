---
sketch: 031-phase-12.10-designed-screens
name: phase-12.10-designed-screens
phase: "12.10"
question: "As telas novas do botão de redirecionamento em posts e stories — a linha no cartão do post (uma âncora de 44 px com o rótulo do administrador e o chevron, colada na mídia ou sob a legenda, de 320 a 680 px, em claro e escuro, sob as cinco marcas com o contraste medido), a pílula no visualizador de stories (cinco fundos, três larguras, o pior caso de 320 × 568 com a legenda aberta e a pilha medida, rótulo de 24 caracteres, pausa e volta), o bloco “Botão” do compositor e da edição do post (página do app ou link externo, recusas, tudo ou nada, remover), a linha “Botão” e a folha “Botão do story” do compositor de story, o marcador “Com botão” no histórico, leitor de tela, ordem de foco e quem vê o quê — leem como a linguagem do protótipo em claro e escuro, sob qualquer marca, em 320 e 390 px? 50 quadros em 11 grupos, com duas demonstrações interativas."
screens:
  - post-foto-320-360-390-430
  - post-cinco-tipos-de-post-390
  - post-foto-com-anexos-e-cartao-de-link-390-e-320
  - post-coluna-de-680-claro-e-escuro
  - post-rotulo-de-1-e-de-24-caracteres-320
  - post-link-externo-e-pagina-do-app-mesmo-visual
  - linha-repouso-hover-pressionada-foco-e-24-caracteres
  - linha-sob-as-cinco-marcas-em-claro-e-escuro-medida
  - marcas-tabela-de-contraste-medida
  - alternativa-a-ui-1-linha-com-fundo-da-marca-ou-rotulo-neutro
  - alternativa-a-ui-2-borda-so-embaixo-e-anel-de-fora
  - alternativa-a-ui-3-linha-depois-de-todo-o-bloco-de-midia
  - onde-aparece-inicio-explorar-comunidade-pagina-do-post-e-busca
  - onde-aparece-amostra-de-comunidade-trancada
  - onde-nao-aparece-grade-do-perfil-e-reels
  - linha-removida-pagina-desligada-sem-vao-e-sem-divisor
  - pilula-sobre-cinco-fundos-320x568
  - pilula-com-e-sem-legenda-em-360-390-430
  - pilula-pior-caso-320x568-legenda-aberta-e-acoes-em-duas-linhas-medido
  - pilula-rotulo-de-24-caracteres-e-o-mais-largo-320
  - pilula-sob-as-cinco-marcas-em-claro-e-escuro-tinta-e-fundo
  - alternativa-a-ui-5-pilula-preta-ou-branca
  - alternativa-a-ui-6-glifo-de-link-externo
  - pilula-repouso-pressionada-e-foco
  - visualizador-antes-do-toque-pausado-e-na-volta
  - pilula-ao-lado-do-play-e-do-retry
  - pilula-no-destaque-na-pagina-do-story-e-no-historico
  - compositor-linha-adicionar-botao-fechada-390-e-320
  - compositor-bloco-aberto-vazio-meio-preenchido-e-completo
  - compositor-pagina-do-app-seletor-fechado-aberto-e-sem-paginas
  - compositor-link-externo-vazio-valido-e-recusas
  - compositor-recusa-do-servidor-e-papel-recusado
  - editar-publicacao-preenchida-removida-e-pagina-desligada
  - demo-1-bloco-do-post-ao-vivo
  - story-publicar-linhas-destaque-e-botao-320-360-390
  - story-publicar-folha-vazia-meio-preenchida-e-completa
  - story-publicar-folha-recusas-e-os-dois-campos-vazios
  - story-publicar-folha-sobre-o-teclado-320x568
  - story-publicar-previa-inerte-recusa-e-publicando
  - demo-2-folha-do-story-ao-vivo
  - leitor-de-tela-a-linha-a-pilula-o-bloco-e-a-folha
  - ordem-de-foco-o-cartao-e-o-visualizador
  - matriz-quem-ve-o-campo-a-linha-e-a-pilula
  - alternativa-a-ui-8-esconder-a-pilula-com-a-legenda-aberta
  - alternativa-a-ui-9-botao-lado-a-lado-com-destaque
  - alternativa-a-ui-10-sem-previa-no-compositor-do-story
  - alternativa-a-ui-11-bloco-sempre-aberto-ou-sem-previa
  - alternativa-a-ui-12-confirmar-a-remocao-e-sem-marcador
  - alternativa-rotulo-do-botao-da-folha-concluir
  - defaults-a-confirmar-fase-12-10
winner: null
tags: [phase-12.10, design-review, D-33, D-965, D-975, D-983, UI-04, feed, stories, composer, redirect-button]
status: approved
approved: true
approved_by: Igor (recorded by Claude on Igor's instruction)
approved_at: 2026-12-10
approval_kind: provisional
changes_requested: []
---

# Sketch 031: telas novas do botão de redirecionamento (Fase 12.10)

## Pergunta de design

A linha do botão no cartão do post, a pílula no visualizador de stories, o bloco “Botão” do compositor e da edição do post, a linha “Botão” com a folha “Botão do story” no compositor de story e o marcador “Com botão” no histórico leem como a linguagem do protótipo, em claro e escuro, sob qualquer marca do tenant, em 320 e 390 px?

## Como abrir

```
open .planning/sketches/031-phase-12.10-designed-screens/index.html
```

Um arquivo só, sem rede (nenhuma fonte, folha de estilo, script ou imagem remotos). Os botões da barra de cima trocam tema e marca nos quadros de um aparelho só; os quadros em pares claro e escuro fixam o tema. Duas demonstrações têm interação de verdade (`demo-1-bloco-do-post-ao-vivo` e `demo-2-folha-do-story-ao-vivo`), a tabela de contraste lê as cores que o seu navegador desenhou, e o último quadro (`defaults-a-confirmar-fase-12-10`) tem botões de rádio que viram um resumo para você copiar e colar (nada ali grava a aprovação).

## Os 50 quadros, em 11 grupos

1. **A linha no cartão do post** (6): foto em 320, 360, 390 e 430 px; os cinco tipos de post (foto, carrossel, vídeo, texto, link); foto com anexos e cartão de link; coluna de 680 px em claro e escuro; rótulo de 1 e de 24 caracteres em 320 px; link externo e página do app com o mesmo visual.
2. **A linha sozinha** (6): repouso, hover, pressionada, foco e 24 caracteres; sob as cinco marcas em claro e escuro, medida; a tabela de contraste; as alternativas A-UI-1, A-UI-2 e A-UI-3.
3. **Onde o cartão aparece** (3): Início, Explorar, comunidade, página do post e busca; a amostra de uma comunidade trancada; onde a linha não aparece (a grade do perfil e o Reels).
4. **A linha desaparece** (1): a página desligada, sem vão e sem divisor, com a diferença de altura medida.
5. **A pílula no visualizador de stories** (7): cinco fundos em 320 × 568; com e sem legenda em 360, 390 e 430; o pior caso de 320 × 568 com a legenda aberta e a pilha medida; o rótulo de 24 caracteres; sob as cinco marcas, com a tinta e o fundo; as alternativas A-UI-5 e A-UI-6.
6. **A pílula em uso** (4): repouso, pressionada e foco; antes do toque, pausado e na volta; ao lado do selo de play e do retry; dentro de um destaque, na página do story e no histórico.
7. **O bloco “Botão” do compositor de post e da tela de editar** (7): a linha “Adicionar botão” fechada; o bloco aberto, vazio, meio preenchido e completo; página do app com o seletor fechado, aberto e sem páginas; link externo e as recusas; recusa do servidor e do papel; a tela de editar (preenchida, removida, página desligada); a demonstração 1.
8. **A linha “Botão” e a folha do compositor de story** (6): as duas linhas empilhadas em 320, 360 e 390; a folha vazia, meio preenchida e completa; as recusas e os dois campos vazios; a folha sobre o teclado em 320 × 568; a pílula inerte, a recusa de publicar e o publicando; a demonstração 2.
9. **Leitor de tela e teclado** (2): o que se anuncia em cada peça nova e a ordem de foco do cartão e do visualizador.
10. **Quem vê o quê** (1): a matriz por papel.
11. **Alternativas e os catorze padrões** (7): A-UI-8, 9, 10, 11 e 12, o rótulo da folha (“Concluir”) e a folha `defaults-a-confirmar-fase-12-10` (A-UI-1, 2, 3, 5 e 6 estão nos grupos 2 e 5; A-UI-4 está no grupo 3; A-UI-7, 13 e 14 são comportamento e estão nas demonstrações e no quadro da pausa).

## O que o desenho achou (números medidos no Chrome, com a fonte de reserva do sistema)

1. **[A-UI-1 · o rótulo e o chevron da linha do post na cor da marca falham em duas marcas, e o hover piora.]** Razão medida (rótulo 14/700, precisa 4,5:1; chevron, 3:1), sobre a superfície do cartão: **Amarelo claro, tema claro: 1,63:1 (os dois falham); Marinho escuro, tema escuro: 3,13:1 (o rótulo falha, o chevron passa)**. No hover (a linha ganha o fundo `bg-card-hover`), o rótulo mede **Amarelo claro 1,56:1 e Marinho escuro 2,67:1 (as mesmas duas falham, um pouco pior)**; o Azul claro cai para 4,67:1 e ainda passa. As demais passam; o pior caso que passa em repouso é o Azul claro com 4,88:1. É o mesmo número do banner da 12.9, que o Igor manteve. A saída B (fundo da marca com a tinta `text-on-button`, calculada) vai de 4,88:1 a 14,22:1 e não falha em nenhuma marca; a saída C (rótulo neutro, só o chevron na marca) resolve o rótulo mas deixa o chevron do Amarelo claro em 1,63:1. Os números e as duas saídas estão em `marcas-tabela-de-contraste-medida` e `alternativa-a-ui-1-…`. A escolha é sua.
2. **[UI-D-961 · a linha do post precisa de `py-2`, ou o rótulo de duas linhas fica colado nas bordas.]** O UI-SPEC pede `min-h-11` e o rótulo em 14/700 com altura de linha de 21 px. Com 24 “M” em 320 px o rótulo quebra em duas linhas (42 px) e, sem padding vertical, sobra 1 px de ar em cima e embaixo. O desenho usa **`min-h-11 py-2`**: com uma linha a linha continua com **44 px** (8 + 21 + 8 = 37, menos que 44), com duas ela vai a **60 px** (8 + 42 + 8 e as duas bordas) e tem ar. É um acréscimo ao UI-SPEC; sem ele a segunda linha só não é cortada por sorte.
3. **[UI-D-963 · a pílula precisa trocar o `h-11` do botão entregue.]** O `buttonClasses({ variant: 'brand', size: 'md' })` fixa `h-11 px-5 text-sm gap-2`. Com o `h-11`, 24 “M” em 320 px quebram em duas linhas dentro de 44 px (1 px de ar). O desenho usa **`h-auto min-h-11 py-2`**: 1 linha = **44 px**, 2 linhas = **58 px**, com 8 px de ar. O quadro `pilula-rotulo-de-24-caracteres-e-o-mais-largo-320` mostra os três casos; o terceiro é o erro (a chamada sem a troca) com o número do ar medido.
4. **[UI-D-966 · a pilha da pílula não toca o cabeçalho nem no pior caso.]** Em 320 × 568, com área segura (topo 47 px, base 34 px), cinco ações do administrador em duas linhas (92 px) e a legenda: **legenda fechada, folga de 189 px; legenda aberta, 111 px; legenda tão longa que bate no teto de 40% da altura (rola por dentro), 40 px.** Nenhum dos três chega a 0, então a pílula fica com a legenda aberta (A-UI-8 mantida como padrão); a alternativa (esconder a pílula) está desenhada caso você a queira.
5. **[UI-D-963 · a pílula legível sobre qualquer fundo.]** O preenchimento da marca contra o fundo mede 4,88:1 (foto branca), 4,30:1 (foto preta) e 1,00:1 (fundo na cor da marca): o que dá a borda é a **sombra escura de 40%** (no branco) e o **anel de 1 px a 40% de branco** (no preto e na cor da marca, 3,66:1 e 2,02:1). Sobre foto cheia de detalhe e sobre poster de vídeo a borda vem da sombra e do anel, não de um contraste sólido. A tinta do texto contra o preenchimento passa nas dez combinações (marca × tema): **de 4,88:1 (Azul claro) a 14,22:1 (Marinho claro)**.
6. **[UI-D-967 · o `maxlength` nativo do campo “Texto do botão” conta unidades UTF-16.]** O UI-SPEC conta em caracteres Unicode. Com `maxLength={24}` nativo, 24 emojis param em 12 e o contador mostra 12/24; e o erro “O texto do botão pode ter até 24 caracteres.” nunca aparece ao digitar (só por recusa do servidor). As duas demonstrações **não usam o `maxlength`**: contam por caractere (24 emojis = 24/24 sem erro; o 25º mostra o erro). Se o plano usar o `Input` com `maxLength`, esse comportamento muda; a escolha é do plano.
7. **[UI-D-970 · a linha “Botão” e a linha “Destaque” empilhadas.]** A D-977 diz “ao lado” e o UI-SPEC empilhou as duas (A-UI-9). Em 320 px cada metade teria cerca de 136 px: “Destaque Bastidores” e “Botão Quero entrar na…” já truncam forte, só o “Nenhum” cabe. O quadro `alternativa-a-ui-9-…` mostra os dois lados; o padrão é empilhar.
8. **[Espaçamento que o UI-SPEC não dá.]** Quando o post não tem mídia, a linha vem logo sob a legenda e, sem um respiro, o texto encosta na borda de cima da linha. O desenho usa **12 px** entre a legenda e a linha nesse caso (com mídia, a linha fica colada na mídia, 0 px, como pede o UI-SPEC).
9. **[Texto que falta no UI-SPEC.]** A recusa de um link na linha “Botão” do compositor de story (“O link não foi aceito.”, 12 px em cor de perigo) é um texto que o desenho inventou: o UI-SPEC dá a frase do cartão de alerta do topo (“Não foi possível usar o botão. Confira o texto e o link e tente de novo.”), não a da linha. O plano precisa decidir se a linha leva texto próprio ou só o anel de perigo.

## O que este sketch não prova

Nenhum celular de verdade (nem o toque, nem o teclado, nem o anel de foco, nem a área segura real), nenhum leitor de tela, nem Safari nem Firefox (só o Chrome sem cabeça). **A Manrope não está instalada nesta máquina**: tudo foi medido com a fonte de reserva do sistema, um pouco mais estreita; os números de linhas de texto (legendas de três linhas, a quebra de 24 caracteres) podem subir uma linha com a Manrope, as larguras e alturas de mídia não mudam. O seletor de página é um desenho do que o sistema mostra; a lista aberta real é do iOS ou do Android. O teclado do quadro de 320 × 568 é um desenho, não o do sistema. Nenhuma rede, nenhuma foto de verdade (os gradientes e as listras são conteúdo simulado) e nenhuma rolagem real. **O toque na pílula (pausar o story e abrir a nova aba) não é executado**: o quadro `visualizador-antes-do-toque-pausado-e-na-volta` só desenha os três momentos. O leitor de tela da tabela foi derivado do código e das regras entregues, não ouvido. As duas demonstrações foram exercitadas por um roteiro de cliques no Chrome sem cabeça (48 verificações, sem erro de console), não por uma pessoa.

## Os catorze padrões e o rótulo da folha

A folha `defaults-a-confirmar-fase-12-10` traz as A-UI-1 a A-UI-14 do UI-SPEC e o rótulo “Concluir” (o checker marcou como FLAG que ele não tem substantivo; as saídas são “Concluir botão” e “Aplicar botão”). O que o desenho recomenda, em uma linha cada:

- **A-UI-1**: decida o contraste (item 1 dos achados). Se mantiver como está, o Amarelo claro (1,63:1) e o Marinho escuro (3,13:1) ficam abaixo do exigido, como no banner da 12.9.
- **A-UI-9**: empilhar (padrão) em vez de lado a lado; a alternativa trunca em 320 px.
- **Rótulo da folha**: “Concluir” sozinho é curto demais para quem usa leitor de tela; “Concluir botão” é a recomendação do checker. “Salvar” não serve, porque aqui nada é salvo até “Publicar”.
- Os outros onze ficam como estão desenhados se você não responder (a folha diz isso em cima).

## Registro da aprovação

A linha `approved: true` foi gravada pelo Claude em 2026-12-10 por instrução do Igor. Depois de o sketch ser entregue, com os três pontos em aberto nomeados (A-UI-1, A-UI-9 e o rótulo da folha) e a pergunta se aprovava como provisório mantendo-os como desenhados, ele respondeu "aprovado ja pode atualizar ai o arquivo e continuar". É uma aprovação **provisória**, e isto é o que ela **não** diz:

- O Igor não respondeu uma a uma as catorze linhas de `defaults-a-confirmar-fase-12-10`; vale como "manter os catorze padrões A-UI-1 a A-UI-14 como estão desenhados".
- **A-UI-1 mantida como está:** o rótulo e o chevron da linha do post ficam na cor da marca (D-969). Isso deixa o Amarelo claro (1,63:1) e o rótulo do Marinho escuro (3,13:1) abaixo do contraste exigido, e o hover um pouco pior (item 1 dos achados), como no banner da 12.9. A saída B ou C não foi escolhida; se ele a quiser, é uma mudança de uma linha de classe, e o banner só concorda se mudar junto.
- **A-UI-9 mantida como está:** a linha "Botão" fica empilhada sob a linha "Destaque" no compositor de story, não ao lado.
- **Rótulo da folha:** fica **"Concluir"**, como no UI-SPEC. O FLAG do checker (sem substantivo) não foi atendido; "Concluir botão" e "Aplicar botão" continuam desenhados como saídas.
- **Os acréscimos ao UI-SPEC que o desenho mediu valem como parte da aprovação**, porque os planos web partem deles: `min-h-11 py-2` na linha do post (item 2), `h-auto min-h-11 py-2` na pílula (item 3), 12 px entre a legenda e a linha quando o post não tem mídia (item 8) e o campo de texto sem `maxlength` nativo, contado em caracteres Unicode (item 6).
- **O texto da recusa na linha "Botão" do story** ("O link não foi aceito.", item 9) é do desenho, não do UI-SPEC; o plano decide se a linha leva texto próprio ou só o anel de perigo.
- Esta aprovação não cobre nada que o sketch não prova (a seção acima): celular de verdade, leitor de tela, Safari e Firefox, a fonte Manrope e o toque que pausa o story e abre a nova aba. Isso é do ledger de provas manuais da fase.
- A revisão da equipe de design continua sendo um passo seguinte (D-33), como nas fases anteriores.
