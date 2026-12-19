---
sketch: 032-phase-12.12-designed-screens
name: phase-12.12-designed-screens
phase: "12.12"
question: "As telas novas dos vídeos do canal do YouTube do cliente — a lista /videos e a página de um vídeo (player 16:9, descrição com “Ver mais”, o estado “Vídeo indisponível no YouTube” com e sem “Tentar de novo”, sem conexão), o Short no feed, na página do post e no Reels (fachada, a camada transparente da versão A contra os controles do YouTube da versão B), o vídeo na aula, no replay da live e no evento, a gestão (três entradas, lista com pílulas por destino, vazio, erro), a tela de importar (link, recusas, tipo, detalhes, “Onde aparece”, folhas de escolha, enviando, sucesso e falha), a tela de editar (verificar de novo, remover, destaque) e o Início composto (fileira de cinco pílulas e cartão em destaque a 320, 360 e 390 px, claro e escuro, cinco marcas, com o contraste medido e a comparação com o protótipo) — leem como a linguagem do protótipo, em claro e escuro, sob qualquer marca, em 320 e 390 px? 44 quadros em 10 grupos, com quatro demonstrações interativas."
screens:
  - videos-lista-no-celular
  - videos-lista-768-e-1280
  - videos-vazio-e-carregando
  - videos-erro-offline-e-carregar-mais
  - pagina-do-video-celular-e-coluna-de-680
  - pagina-descricao-aberta-e-sem-descricao
  - pagina-indisponivel-servidor-e-do-player
  - pagina-sem-conexao-carregando-e-erro
  - indisponivel-medidas-288-328-680
  - short-no-feed-quatro-estados
  - demo-3-um-player-por-vez
  - short-na-pagina-do-post
  - reels-a-camada-transparente-demo-4
  - reels-b-controles-do-youtube
  - reels-indisponivel-e-erro-do-player
  - reels-desktop-9-16
  - aula-com-video-do-youtube
  - aula-formulario-do-admin-estado-youtube
  - demo-2-replay-da-live
  - evento-bloco-video-do-evento
  - gestao-tres-entradas
  - gestao-lista-com-linhas-e-aviso
  - gestao-vazio-carregando-erro-e-offline
  - importar-passo-1-o-link
  - importar-recusas-do-link
  - importar-tipo-e-detalhes
  - importar-onde-aparece
  - importar-folhas-de-escolha-e-troca
  - importar-enviando-sucesso-e-falha
  - demo-1-importar-ao-vivo
  - alternativa-a-ui-1043-um-botao-adicionar-lugar
  - editar-tela-completa
  - editar-indisponivel-e-verificar-de-novo
  - editar-remover-confirmacao
  - editar-destaque-so-na-secao
  - inicio-composto-320-360-390
  - inicio-pilulas-e-card-claro-escuro-azul-amarelo
  - inicio-poucas-pilulas
  - inicio-card-estados
  - inicio-desktop-1280
  - comparacao-com-o-prototipo
  - contraste-medido-das-cores-da-marca
  - leitor-de-tela-foco-e-quem-ve
  - padroes-a-confirmar
winner: null
tags: [phase-12.12, design-review, D-33, UI-04, youtube-videos, reels, import, feed, member-area, admin]
status: approved
approved: true
approved_by: Igor (recorded by Claude on Igor's instruction)
approved_at: 2026-12-18
approval_kind: provisional
changes_requested: []
---

# Sketch 032: telas novas dos vídeos do YouTube (Fase 12.12)

## Pergunta de design

A lista de vídeos, a página de um vídeo, o Short no feed e no Reels, o vídeo na aula, no replay e no evento, a gestão, a importação, a edição e o Início composto (pílulas e cartão em destaque) leem como a linguagem do protótipo, em claro e escuro, sob qualquer marca do tenant, em 320 e 390 px?

## Como abrir

```
open .planning/sketches/032-phase-12.12-designed-screens/index.html
```

Um arquivo só, sem rede (nenhuma fonte, folha de estilo, script ou imagem remotos; os endereços do YouTube que aparecem são só texto na tela). Tudo é fictício: o tenant “Atelier Aurora”, os vídeos, os nomes e os números. Os botões da barra de cima trocam tema, marca (cinco) e largura (320, 360, 390) nos quadros de um aparelho só; os quadros em pares ou em colunas fixam o que mostram. Quatro demonstrações têm interação de verdade:

- `demo-1-importar-ao-vivo`: o fluxo inteiro de importar. Cole `youtu.be/Qm8xP2vK9aT` (vídeo longo), `youtu.be/sH0rt4Dica1` (Short), `youtu.be/dup1icate01` (já importado), `youtu.be/pr1vate0000` (incorporação desligada), `youtu.be/n0tf0und001` (não encontrado) ou `youtu.be/n0read00001` (sem título). Os destinos, o aviso de conteúdo restrito, a frase de “nenhum lugar”, o envio e a falha com os valores mantidos funcionam.
- `demo-2-replay-da-live`: “Assistir ao replay” troca a capa pelo player na mesma caixa, com o fade de 0,25 s.
- `demo-3-um-player-por-vez`: tocar em um Short monta o player e devolve os outros à fachada.
- `demo-4` (dentro de `reels-a-camada-transparente-demo-4`): um toque pausa, dois toques curtem, o botão de som alterna; “mostrar a camada” desenha a camada transparente.

A tabela de contraste lê as cores que o seu navegador desenhou, e os quadros de medidas (`indisponivel-medidas-288-328-680`, o campo do link de `importar-passo-1-o-link`) medem a altura e a largura reais no seu navegador.

## Os 44 quadros, em 10 grupos

1. **F1 · A lista /videos** (4): a lista no celular; 768 e 1280 px (2 e 3 colunas); vazio e carregando; erro, sem conexão e “Carregar mais”.
2. **F2 · A página de um vídeo** (5): o celular e a coluna de 680 px; descrição aberta e sem descrição; indisponível (marcado pelo servidor e erro do player); sem conexão, carregando e erro; as medidas da caixa indisponível a 288, 328 e 680 px.
3. **F3 · O Short** (7): no feed em quatro estados; a demonstração 3; na página do post; no Reels, versão A (camada transparente, demonstração 4) e versão B (controles do YouTube); indisponível e erro do player no Reels; o Reels no desktop (9:16).
4. **F4 · Aula, replay e evento** (4): a aula com o player; o formulário da aula com o novo estado “YouTube”; o replay da live (demonstração 2); o bloco “Vídeo do evento” e a linha do formulário do evento.
5. **F5 · Gestão** (3): as três entradas; a lista com linhas, pílulas por destino e o aviso; vazio, carregando, erro e sem conexão.
6. **F6 · Importar** (8): o passo do link (com a alternativa de botão embaixo); as recusas; tipo e detalhes; “Onde aparece” em quatro estados; as folhas de escolha e a troca; enviando, sucesso e falha; a demonstração 1; a alternativa de um botão “Adicionar lugar” (A-UI-1043).
7. **F7 · Editar** (4): a tela completa; indisponível e “Verificar de novo”; confirmar a remoção; o “Destaque” só enquanto o vídeo está na seção.
8. **F8 · O Início composto** (7): 320, 360 e 390 px; claro e escuro em Azul e Amarelo; poucas pílulas; os estados do cartão (normal, sem descrição, indisponível com a alternativa D-6, capa com falha, carregando); o desktop de 1280 px; a comparação lado a lado com o protótipo; o contraste medido das cinco marcas.
9. **Leitor de tela, foco e quem vê** (1): o nome lido de cada peça nova, a ordem do foco e a matriz por papel e módulo.
10. **Padrões para confirmar** (1): A-UI-1 a A-UI-14, O-2 a O-6 e os seis achados novos D-1 a D-6, cada um com o quadro onde aparece.

## O que o desenho achou (números lidos do navegador, com a fonte de reserva do sistema)

1. **[D-3 · “Em destaque” na cor da marca falha em três combinações.]** O texto de 12 px “Em destaque” da linha de gestão (UI-D-1037), na cor da marca sobre o tom de 10% da marca, precisa de 4,5:1 e mede: **Azul claro 4,27:1, Amarelo claro 1,55:1 e Marinho escuro 2,86:1 (falham)**; Verde claro 4,61:1 e Coral claro 4,51:1 passam por pouco; as demais passam. A pílula do filtro atual (ícone sobre o preenchimento do botão, mínimo 3:1) passa em todas, com **4,88:1 no pior caso**. A alternativa medida no mesmo quadro é a pílula “Em destaque” preenchida com o par do botão (a tinta e o preenchimento da pílula atual): passa em todas as marcas, **mínimo 4,88:1**. É o mesmo problema do banner da 12.9 e do botão da 12.10; a decisão é sua (item “D-3” dos padrões).
2. **[D-4 · a caixa “indisponível” cresce com “Tentar de novo” a 288 px.]** Sem o botão, a caixa mantém 16:9 a 288, 328 e 680 px (162, 185 e 383 px de altura). Com “Tentar de novo” ela mantém a 328 e a 680, mas a **288 px passa de 162 para 175 px (13 px além de 16:9)**, e a página embaixo desce quando o iframe falha. O UI-SPEC diz que a caixa é 16:9; para manter 16:9 a 288 px o botão teria de caber no espaço ou a caixa ganhar `min-h`. Escolha do plano.
3. **[D-5 · o campo do link fica estreito a 360 px.]** Ao lado de “Buscar vídeo”, o campo mede **157 px** e o exemplo do placeholder é cortado; com o botão embaixo, em largura inteira, mede **294 px** e o exemplo cabe. As duas versões estão no quadro `importar-passo-1-o-link`; o padrão desenhado é o do contrato (lado a lado).
4. **[D-6 · o título do cartão em destaque quando indisponível.]** O contrato troca o círculo de play pela pílula “Indisponível no YouTube” na mesma linha do título. A 360 px o título fica com cerca de 85 px e vira “Como / montar se…”, cortado. A alternativa desenhada põe a pílula embaixo do título. Visível em `inicio-card-estados`.
5. **[D-1 · a largura da lista no desktop não está no contrato.]** O UI-SPEC diz `md:grid-cols-2 xl:grid-cols-3` e `gap-x-4 gap-y-6`, mas não a largura da coluna. Desenhei **960 px com 3 colunas de 299 px**.
6. **[D-2 · a borda das pílulas.]** O contrato diz `border`; o protótipo usa `border-secondary`. Desenhei o contrato; o protótipo é um pouco mais firme. Os dois estão lado a lado em `comparacao-com-o-prototipo`.
7. **[O-4 · o risco da versão A do Reels.]** A versão A (a do contrato) põe uma camada transparente sobre o iframe do YouTube e dirige o player por mensagens da API (play, pause, mute), com `controls=0`. Se a política do YouTube não aceitar a camada por cima, o plano cai para a versão B (sem camada; controles do próprio YouTube; sem toque para pausar nem duplo toque para curtir sobre o vídeo; a legenda sobe). As duas estão desenhadas lado a lado; a pesquisa precisa ler a política atual antes do plano do Reels.
8. **[Ajuste do desenho no bloco do Reels.]** O bloco “Vídeo indisponível” / “Não foi possível reproduzir este vídeo” é desenhado com 72 px de folga à direita para não cobrir a coluna de ações (avatar, curtir, comentar, enviar). O UI-SPEC fala de “um bloco do tamanho da página”; a folga é do desenho.

## O que este sketch não prova

Nenhum celular de verdade (nem o toque, nem o anel de foco, nem a área segura), nenhum leitor de tela, nem Safari nem Firefox (só o Chrome sem cabeça). **Nenhum iframe do YouTube existe aqui**: o “player” é um quadro desenhado, então não prova o que o YouTube desenha de verdade, nem a política do O-4, nem as mensagens de erro do player. **A Manrope não está instalada nesta máquina**: tudo foi medido com a fonte de reserva do sistema, um pouco mais estreita; as larguras e alturas de mídia não mudam, mas o número de linhas de texto (títulos de duas linhas, a quebra de “Indisponível no YouTube”) pode subir uma linha com a Manrope. As miniaturas são degradês, não capas reais. A demonstração 1 simula as respostas do servidor com seis links fixos. Isso é do ledger de provas manuais da fase.

## Os padrões e as perguntas para confirmar

O último quadro (`padroes-a-confirmar`) traz **A-UI-1 a A-UI-14** e **O-2 a O-6** do UI-SPEC e os seis achados novos **D-1 a D-6**, cada um com o quadro onde aparece. Em uma linha cada, o que o desenho recomenda:

- **D-3**: trocar o “Em destaque” por pílula preenchida com o par do botão (mínimo 4,88:1), ou aceitar o tom da marca e registrar que Azul claro, Amarelo claro e Marinho escuro ficam abaixo de 4,5:1, como no banner da 12.9.
- **D-5**: botão embaixo, em largura inteira (294 px contra 157 px).
- **D-6**: pílula embaixo do título no cartão indisponível.
- **D-4**: decidir se a caixa pode crescer a 288 px ou se o botão cabe no espaço.
- **D-1** e **D-2**: confirmar 960 px com 3 colunas e a borda do contrato.
- **O-4 / A-UI-6**: ficar na versão A (camada) até a pesquisa ler a política do YouTube; a B está pronta como reserva.
- Os demais ficam como estão desenhados se você não responder (a folha diz isso em cima).

## Registro da aprovação

A linha `approved: true` foi gravada pelo Claude em 2026-12-18 por instrução do Igor, não pelo Igor. Depois de o sketch ser entregue, com os achados D-1 a D-6 nomeados e a pergunta se aprovava como está, escolhia variantes ou queria mais exploração, ele respondeu “aprovado pode atulizar o arquivo voe mesmo e continuar”. É uma aprovação **provisória**, e isto é o que ela **não** diz:

- O Igor não respondeu um a um os achados D-1 a D-6 nem as A-UI-1 a A-UI-14 e O-2 a O-6 do último quadro. Vale como “manter tudo como está desenhado”: a versão do contrato em cada ponto, nenhuma alternativa escolhida.
- **D-3 mantido como está:** o “Em destaque” da linha de gestão fica no tom da marca (UI-D-1037). Isso deixa o Azul claro (4,27:1), o Amarelo claro (1,55:1) e o Marinho escuro (2,86:1) abaixo de 4,5:1. A pílula preenchida com o par do botão (mínimo 4,88:1) não foi escolhida; se ele a quiser, é uma mudança de classe de uma linha.
- **D-5 mantido como está:** o campo do link fica ao lado de “Buscar vídeo” (157 px a 360 px, exemplo cortado), não com o botão embaixo.
- **D-6 mantido como está:** a pílula “Indisponível no YouTube” fica na linha do título no cartão em destaque, e a 360 px o título é cortado.
- **D-4 mantido como está:** a caixa “indisponível” com “Tentar de novo” cresce 13 px além de 16:9 a 288 px; o plano decide se isso é aceito ou se o botão passa a caber.
- **D-1 e D-2 mantidos como estão:** lista de 960 px com 3 colunas no desktop e a borda do contrato (`border`), não a do protótipo.
- **O-4 / A-UI-6 mantido como está:** o Reels usa a versão A (camada transparente sobre o player). A versão B (controles do YouTube) continua desenhada como reserva, e a pesquisa ainda precisa ler a política atual do YouTube antes do plano do Reels; se a política não aceitar a camada, a escolha volta ao Igor.
- **Atualização de 2026-12-19, O-4 respondido pelo Igor:** a pesquisa confirmou na página de regras do YouTube (lida em 2026-12-18) que a camada transparente da versão A não é permitida, e o Igor escolheu o **B-estrito** (D-1002 no `12.12-CONTEXT.md`): nada na frente do player; legenda e ações numa barra embaixo da caixa 9:16 no celular e ao lado no desktop. Isso **reverte o padrão A aprovado acima**. O quadro `reels-b-controles-do-youtube` deste sketch ainda mantém a legenda sobre o vídeo e **não** mostra o B-estrito; um quadro novo do B-estrito precisa da aprovação dele antes do Reels ser codado.
- Os acréscimos que o desenho mediu valem como parte da aprovação, porque os planos web partem deles: a folga de 72 px à direita do bloco “indisponível” no Reels (item 8 dos achados).
- Esta aprovação não cobre nada que o sketch não prova (a seção acima): celular de verdade, leitor de tela, Safari e Firefox, a fonte Manrope, nenhum iframe real do YouTube e a política do O-4. Isso é do ledger de provas manuais da fase.
- A revisão da equipe de design continua sendo um passo seguinte (D-33), como nas fases anteriores.

O portão do sketch da 12.12 (UI-SPEC, “Sketch gate”, O-1) está aberto com esta aprovação provisória, e os planos de tela da fase podem seguir.
