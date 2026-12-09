# Glowup: design

## Conceito: quarto escuro

A foto é a única coisa acesa. Todo o resto é o escuro em volta dela, como num laboratório de
revelação. A interface não compete com a imagem: aparece quando precisa e volta para a sombra
quando a pessoa está pintando.

Dois gestos dão a identidade:

- **Revelação.** Tudo que entra na tela nasce como uma imagem no banho químico: começa desfocado
  e sem contraste, e assenta em nitidez. Serve para painéis, títulos, miniaturas e para o antes/depois.
- **Luz de segurança.** Um único acento âmbar, bem contido, marca apenas o que está ativo agora.
  Nunca decora. Se dois elementos parecem igualmente ativos, um deles está errado.

## Paleta

| Token | Valor | Uso |
| --- | --- | --- |
| `--ink` | `#0b0b0c` | fundo da aplicação |
| `--ink-2` | `#131315` | superfícies (painéis, folhas) |
| `--ink-3` | `#1d1d20` | superfície elevada, trilho de slider |
| `--line` | `rgb(255 255 255 / 0.1)` | divisórias finas |
| `--paper` | `#f4f1ec` | texto principal, ícones |
| `--paper-2` | `rgb(244 241 236 / 0.68)` | texto secundário (contraste AA sobre `--ink`) |
| `--safe` | `#ffb877` | acento único: estado ativo, foco, progresso |

Branco levemente quente, como papel de fotografia, em vez de branco puro. Não há modo claro:
num quarto escuro a luz acesa é a foto.

## Tipografia

- **Instrument Serif** (itálico): marca, títulos, frases de voz. É onde mora a personalidade.
- **Instrument Sans** (variável): rótulos e controles. Valores numéricos em `tabular-nums`.

Fontes servidas pelo próprio site (licença OFL), sem origem externa.

## Formas

Linhas finas de 1px, pílulas para escolhas, folhas com cantos de 20px. Sem sombras decorativas.
Ícones próprios em SVG, traço 1.5, pontas redondas, grade de 24px, sempre `currentColor`.

## Movimento

| Token | Valor | Uso |
| --- | --- | --- |
| `--ease-reveal` | `cubic-bezier(0.16, 1, 0.3, 1)` | entradas, folhas, revelações |
| `--ease-swift` | `cubic-bezier(0.3, 0, 0.1, 1)` | trocas rápidas de estado |
| `--t-fast` | `140ms` | toque, hover, foco |
| `--t-mid` | `260ms` | troca de ferramenta |
| `--t-slow` | `520ms` | revelação, onboarding |

Regras:

- Toda animação informa algo: de onde um painel veio, o que mudou, o que está ativo.
- Enquanto a pessoa pinta, a interface recua: painéis ficam transparentes e o cursor fica em primeiro plano.
- O slider responde ao toque: o botão cresce ao ser pego, o valor sobe para fora do dedo e a linha
  acende até o ponto escolhido. Ao passar pelo zero há um tique visual, e dois toques voltam ao padrão.
- O cursor do pincel mostra tamanho (anel externo) e dureza (anel interno). Ao mudar o tamanho,
  ele pulsa no centro da tela para dar a medida mesmo sem ponteiro.
- O antes/depois entra com uma cortina que atravessa a foto uma vez e para no meio.
- `prefers-reduced-motion`: revelações viram fade curto, sem deslocamento nem desfoque.

## Espera

Quem espera precisa saber três coisas: que está andando, quanto falta e que a foto está segura.

- **Abrir.** A foto aparece na hora, escura e desfocada, e revela junto com a porcentagem. Isso é a
  revelação levada ao pé da letra: o progresso é a própria imagem assentando no banho.
- **Exportar.** Uma miniatura começa apagada e acende parte por parte, conforme cada tile fica pronto.
  O que aparece é o resultado real, não uma animação.
- **Barra.** Linha de 3px em âmbar com uma faísca na ponta. O brilho que corre dentro dela continua
  mesmo quando um passo demora: é o sinal de que nada travou. A faísca é o único brilho da interface
  e existe porque marca o que está ativo agora.
- **Número.** Serifa grande em `tabular-nums`, ao lado do passo atual em palavras. Barra e número
  andam juntos e nunca voltam.
- **Tranquilizar.** "Tudo acontece aqui, no seu aparelho." Depois de 7 segundos: "Foto grande leva um
  tempinho. Tá tudo certo."
- **Fim.** A barra chega a 100%, um tique se desenha e a palavra "Pronta" fica um instante na tela.
- **Foto salva.** A cópia sobe para a luz com um brilho âmbar por baixo, um reflexo atravessa a foto e um
  selo âmbar carimba o canto, gira até o lugar, solta faíscas da luz de segurança e desenha um tique. Leva
  cerca de um segundo e se repete a cada "Baixar de novo". No celular, uma vibração curta. Com movimento
  reduzido, o selo aparece pronto, sem nada se mexer.
- **Mosaico.** Um toque que muda a foto, como um filtro, um look, uma luz, abrir uma ferramenta, desfazer ou
  zerar, mostra a espera na própria foto, e não só no painel. A foto se parte em peças, quatro no lado curto, e
  o escuro aparece entre elas. Onda após onda, cada peça sai do lugar, gira um pouco e se encaixa de novo,
  enquanto uma luz âmbar atravessa o mosaico. No meio, um cartão diz o que está sendo feito, em serifa grande:
  "Aplicando Mel", "Vestindo o look Glow", "Procurando a pele". Uma busca mostra também a porcentagem e o passo.
  Depois de 6 segundos sem contagem, a segunda linha vira "Demora um pouco neste aparelho. Nada travou."
- **Fim do mosaico.** Quando o resultado chega, o escuro some e as peças fecham e saem, diagonal por diagonal,
  em cerca de meio segundo. Embaixo delas já está a foto nova: a saída é a revelação do resultado.
- **Nunca pisca, nunca para.** O mosaico só aparece se a espera passar de 140 ms. Esse atraso e tudo que se mexe
  são animações de `transform` e `opacity` em CSS, que o navegador roda fora da página: um passo que segura a
  página por um segundo deixa as peças andando. Por isso a espera é pintada um quadro antes de o trabalho começar
  (`during`, em `src/ui/wait.svelte.ts`). Nada aqui pode ser animado por JavaScript, `background-position` ou
  `border-radius`.
- **Não bloqueia.** O mosaico deixa passar todo toque. Pinça, zoom e os painéis seguem funcionando.
- **Trabalhos curtos**, como remover uma mancha, e a **foto alcançando o controle**, quando um controle não pode
  esperar e a foto mostra um rascunho: a foto fica à vista e em uso. Uma luz âmbar corre em volta dela, por
  dentro da borda, e uma pílula no alto diz o que falta, com três pontos que pulam: "Acertando a mancha…",
  "Terminando o ajuste". Também só depois de 140 ms.
- **Movimento reduzido.** Sem peças: um véu escurece a foto e o cartão diz o que está sendo feito. A luz em
  volta fica parada.
- **Miniaturas de filtro** respiram até ficarem prontas, depois revelam.

## Soltar a foto

A tela inteira aceita a foto, na inicial e no editor. A bandeja da tela inicial é só o convite.

- **Por cima.** O fundo escurece, uma moldura âmbar se fecha nas bordas, os cantos respiram e uma luz
  segue o ponteiro. O texto diz "Pode soltar."
- **Arquivo errado.** A moldura perde a cor, o sinal balança e o texto avisa antes de a pessoa soltar.
- **Soltou.** Um anel se abre no ponto exato da queda e a foto viaja de lá até o centro, onde começa a
  revelar. Não há tela vazia entre soltar e ver a foto.
- **No editor.** O texto muda para "Solta para trocar de foto." e a edição atual é salva antes.
- **Várias de uma vez.** O texto muda para "Solta para montar.", e as fotos abrem como montagem. Com uma montagem
  na mesa, ou no editor de uma foto dela, o que cai entra na montagem: "Solta para pôr na montagem."

## Comparar

Duas comparações, cada uma com uma pergunta:

- O botão da barra superior responde "o que mudou desde a foto original?".
- O botão do painel de filtros responde "o que este filtro faz?". O antes é a foto com todos os
  retoques, só sem o filtro, e as etiquetas dizem "Original" e o nome do filtro.

Tocar divide a foto, segurar mostra o antes. A divisão fica enquanto a pessoa experimenta outros
filtros, para comparar sem perder o lugar. Ela nasce no centro da foto, não da tela, e não sai dela.

## Marca do pincel

A foto mostra sempre o resultado real. A marca laranja de onde se pintou é uma opção, com interruptor
rotulado no painel e tecla `M`. Ligada, ela cobre o resultado, então a própria foto avisa e oferece
"Ver o resultado", o que vale também com o painel recolhido no celular. Cada ferramenta abre com a marca
desligada.

## A ferramenta é o interruptor

As ferramentas com efeito próprio, as de pincel, Manchas, Liquify, Ajustes e Desfoque, não têm botão de
lixeira no painel. A própria ferramenta liga e desliga: com o efeito na foto, o botão mostra uma chavinha
âmbar no canto, e um segundo toque na ferramenta aberta tira o efeito, numa etapa "Limpar" do desfazer. Mais
um toque aplica de novo no Automático. No celular, com o painel recolhido, o toque primeiro reabre o painel.
As outras ferramentas seguem recolhendo o painel no segundo toque.

## Formato do rosto

O menu que era Forma. Quatro ferramentas na fila: Rosto, Olhos, Nariz e boca, e Liquify. Na fileira de menus do
Do Meu Jeito o nome aparece como "Formato", e inteiro no aviso do botão e para o leitor de tela.

- **Camadas.** A foto é lida em camadas: o fundo, o corpo, a cabeça e o interior da boca. Ao abrir a primeira
  ferramenta o app separa tudo no aparelho, e o painel avisa "Fundo travado: o rosto se mexe e o pescoço
  acompanha. Roupa, colar e fundo ficam onde estão." Os controles movem a cabeça, que é cabelo, rosto, orelhas,
  óculos e brincos, e junto dela a pele nua do corpo.
- **O pescoço.** Vai aonde a mandíbula e o queixo vão, para os dois lados e com a cabeça inclinada, e daí para
  baixo acompanha cada vez menos, até voltar à largura que tinha a 30% do comprimento do rosto abaixo do contorno.
  Não há degrau nem emenda entre os dois, porque leem o mesmo movimento.
- **O que cobre o corpo.** Gola, alça, colar e cinto de segurança ficam onde estão, pixel por pixel. A pele entre
  eles e o rosto absorve a diferença, sem nunca ficar espremida a menos da metade. Se a gola encosta na
  mandíbula e a pele não tem para onde ir, o rosto desliza por cima dela.
- **Tamanho da cabeça e comprimento do rosto.** Movem a cabeça sozinha: ombros ficam, e do corpo só o pescoço
  acompanha, onde encosta nela.
- **O que aparece atrás.** Quando o rosto ou o pescoço encolhem, aparece o fundo que escondiam. Isso é
  completado por um modelo de preenchimento, que continua a dobra do travesseiro ou o grão do chão, a partir de
  fundo limpo, sem a cor da beira da pessoa. A sombra de contato e as pontas de barba saem junto com quem as fez,
  e a faixa nova encontra a foto sem degrau de tom. Um palpite liso entra na hora, para ninguém esperar, e o
  completo chega depois.
- **O cartão de preenchimento.** Enquanto o modelo trabalha, o painel mostra a porcentagem, o passo e quanto
  falta, "cerca de 8 s" ou "cerca de 2 min", medido neste aparelho. Os controles funcionam durante. "Cancelar"
  para e deixa o palpite liso, com um botão "Completar com mais qualidade". Se o modelo não baixou, "Tentar de
  novo". A exportação espera o preenchimento acabar.
- **Download.** A primeira vez baixa os modelos, e todo cartão de download mostra a porcentagem real e quanto
  falta, pela velocidade que a rede teve até ali. Só num celular o cartão diz o tamanho, "cerca de 22 MB: melhor
  no Wi-Fi" na separação e "cerca de 29 MB" no preenchimento. No computador não há aviso de tamanho.
- **O que muda no fundo.** Junto de quem se afastou, a borda, o que ela deixava no chão ao lado, e em volta do
  cabelo o chão onde havia pontas soltas, até 10% do tamanho do rosto. Tudo o mais sai igual ao original.
- **Limites.** A mandíbula vai até 9% da meia largura do rosto de cada lado, o maxilar até 10%, e o queixo e o
  comprimento até 6% do comprimento do rosto. São o máximo que saiu limpo nas fotos reais. Num rosto virado, o
  lado largo não anda mais que o de um rosto de frente.
- **Sem separar.** O painel diz o motivo e o que acontece: o fundo perto do rosto mexe junto, e o tamanho da
  cabeça some. Se o modelo não baixou, há um botão para tentar de novo.
- **Controles.** Cada um começa no zero e vai para os dois lados, menos a papada, que só diminui. Mexer é uma
  etapa do desfazer por gesto, e os números ficam no projeto. Um toque duplo volta ao zero.
- **Arrastar.** O controle segue o dedo o tempo todo, mesmo num celular fraco. A foto mostra na hora um rascunho
  do novo formato e, quando o dedo para, o resultado completo, que é o mesmo de sempre, sem perder qualidade.
  Enquanto o completo não chegou, uma luz âmbar corre em volta da foto e uma pílula no alto diz "Terminando o
  ajuste". Elas só aparecem se a espera passar de 140 ms, para não piscar num aparelho rápido, e somem no instante
  em que o completo entra.
  Exportar e salvar o projeto esperam o completo.
- **Rosto.** Em três partes: Contorno (linha da mandíbula, forma do maxilar, queixo, maçãs e têmporas), Altura
  (testa e comprimento) e Cabeça (tamanho e papada). No fim, uma chave desenha em linhas finas o que foi detectado:
  o contorno do rosto, olhos, íris, sobrancelhas, lábios, o meio do rosto e a borda da cabeça, que é o que os
  controles movem. Essas linhas nunca vão para a exportação.
- **Papada.** O controle só aparece quando a foto mostra uma dobra embaixo do queixo. Sem dobra, uma frase diz por
  quê, e nada é adivinhado.
- **Olhos.** Tamanho, ângulo, alongar, abrir e fechar, pupilas e altura das sobrancelhas. Cada controle muda o
  olho inteiro, com pálpebras e cílios, e a pele em volta absorve. Sobrancelha, bochecha e nariz não se mexem.
- **Nariz e boca.** Largura, ponte, comprimento e ponta do nariz. Largura, volume, altura e cantos da boca. Tudo
  começa no zero e nada aqui entra sozinho, em nenhum automático. Nenhum controle do nariz mexe na boca.
- **Dentes.** Largura, volume e cantos mexem nos lábios, que deslizam sobre os dentes. Os dentes não esticam. A
  altura move a boca inteira, lábios e dentes juntos.
- **Vários rostos.** Uma fileira de botões e um anel em cada rosto dizem qual está sendo mexido. Cada rosto guarda
  os próprios números.
- **O interruptor.** O segundo toque em Rosto, Olhos ou Nariz e boca desliga aquela parte e guarda os números, e o
  terceiro liga igual. Zerar tira todos os números e todos os traços, numa etapa.

## Liquify, Ajustes e Desfoque

Os três abrem no Automático, como Pele e Make, com o mesmo seletor no topo do painel e o mesmo desfazer. Foto que
já tem ajuste, deslocamento ou desfoque abre no Manual, sem trocar nada.

- **Liquify.** Um ajuste leve em cada rosto achado: o maxilar vem um pouco para dentro, das maçãs ao queixo, e
  os olhos abrem um pouco. Testa, nariz e boca ficam como estão. Nariz fica de fora de propósito: mexer nele
  muda quem a pessoa é, e os controles de Nariz e boca seguem ali para quem quiser. "Intensidade" responde na hora
  enquanto o dedo anda e entra como uma etapa ao soltar. Sem rosto, o painel diz e o pincel fica livre. No Manual o
  pincel trabalha por cima, com a chave "Travar o fundo" ligada: travado, o pincel só mexe na pessoa, e desligada a
  chave ele mexe em tudo, sem levar os controles junto. Voltar ao Automático refaz os traços a partir da foto, e o
  desfazer traz de volta.
- **Ajustes.** O tom vem da própria foto e cai nos controles de sempre, então dá para refinar sem trocar de
  modo. Só mexe em exposição, contraste, temperatura e tint. Foto já no ponto continua igual e ganha um aviso.
  Sem rosto, mede a foto toda.
- **Desfoque.** O foco vai para a cabeça, com o cabelo dentro do círculo, e o desfoque começa mais suave que o
  padrão do painel. Em foto de grupo o círculo abraça os rostos principais e deixa de fora os do fundo. O círculo
  aparece, mas só se move no Manual, que traz de volta Sem, Radial e Tilt-shift. Sem rosto nada muda, a foto segue
  sem desfoque, o painel diz que o foco fica no centro e a pessoa escolhe o tipo.

## Olhos e dentes

Cor dos olhos, Olho vermelho, Brilho no olhar, Branco do olho e Dentes ficam na sua região, em todos os
rostos achados.

- **Primeira vez.** Ao abrir a ferramenta, o cartão de progresso aparece no topo do painel com o aviso do
  download, e no celular o tamanho, 6 MB. O traço espera e um aviso explica. "Pintar livre" pula a espera.
- **Íris.** A íris sai da própria foto, não só do desenho do modelo: o que é escuro como o meio da íris e não
  mais vermelho que ela, perto do círculo que o modelo dá, fechado numa forma só, sem buraco. A pupila e o
  reflexo da luz ficam dentro; a pele, o branco e os cílios ficam fora. A cor fica dentro da íris mesmo com a
  cabeça inclinada ou o olho virado de lado. O branco do olho acaba onde essa íris começa.
- **Reflexo da luz.** Na Cor dos olhos o reflexo continua branco e claro, em cima da cor nova, sem borda da
  cor antiga. A pupila continua preta. Brilho no olhar realça o reflexo, e Olho vermelho não mexe nele.
- **Interruptor.** "Só na íris", "Só no branco do olho" ou "Só nos dentes". Desligado vale para aquela
  ferramenta enquanto a foto estiver aberta.
- **Traço fora.** A parte de fora some sem erro. Se o traço inteiro cair fora, um aviso aponta o
  interruptor e "Procurar mais rostos" aparece, para o rosto que a primeira busca deixou de lado.
- **Nada a limitar.** Sem rosto, sem dentes à mostra ou sem detector, o painel diz o motivo e o pincel fica
  livre.
- **Vista.** Quando a região fica pronta, a vista fica onde a pessoa deixou: sem zoom e sem arrastar a foto.
  Pinça, roda, teclas e enquadrar seguem com ela.
- **Brilho.** Uma luz fria acende sobre o que o pincel alcança, com borda clara e uma faixa que
  atravessa a tela, e apaga em pouco mais de um segundo. Nenhum aviso aparece por cima da foto. A luz é fria para nunca ser confundida com a marca laranja, que é o que se pintou, e
  não aparece na exportação. Volta a tocar quando o interruptor liga.
- **Automático e Manual.** Seletor no topo do painel. O Automático vem ligado: depois do brilho, a
  ferramenta já aplica em todos os olhos ou dentes achados, numa etapa só, e os controles ajustam o efeito.
  Sem pincel, arrastar move a foto. Manual mostra pincel, borracha e o interruptor, e parte do que o
  Automático fez. Voltar ao Automático troca o que foi pintado pela região. Projeto reaberto com máscara
  abre no Manual, para não apagar trabalho.

## Pele

Manchas, Suavizar, Olheiras, Tom de pele e Iluminador seguem o mesmo caminho dos olhos e dentes, com as
palavras da pele.

- **Busca.** O cartão diz "Procurando a pele", ou "Procurando os olhos" em Olheiras, com o aviso do download
  na primeira vez, e no celular o tamanho. A pele de um rosto já achado sai na hora ao trocar de ferramenta.
- **Foco e brilho.** A vista vai até o rosto, ou até os olhos em Olheiras, quando eles não estão na tela, e a
  luz fria acende sobre a pele.
- **Automático.** O efeito chega em meio segundo, em vez de aparecer de uma vez, para a pessoa ver onde a
  foto mudou. Em Manchas cada mancha some por vez, de cima para baixo. Cada correção ganha um círculo fino sobre a foto: passar o mouse acende o círculo e
  mostra um X, e um toque tira só aquela correção, numa etapa "Tirar correção". Assim um erro entre muitos
  acertos não obriga a perder tudo. Os círculos somem no Manual e na comparação, e o interruptor "Círculos
  nas correções" esconde todos para ver a foto limpa; a escolha fica guardada no aparelho. Sem
  mancha achada, um aviso manda para o Manual.
- **Manual.** Suavizar, Tom de pele e Iluminador trazem pincel, borracha e "Só na pele". Olheiras traz "Só
  nas olheiras". Manchas traz o pincel de healing, também preso à pele.
- **Iluminador.** O limite é a pele, mas o Automático acende só os pontos onde a luz cai: maçãs, ponte do
  nariz, meio da testa, arco do cupido e queixo.

## Make

Batom, Dentes, Blush, Sombra, Delineado, Fox eye, Sobrancelha, Contorno e Sardas seguem o mesmo caminho dos olhos e da
pele, com as palavras de cada uma. Sobrancelha fica aqui porque preenche e colore, como maquiagem; o menu Olhos age
no globo ocular.

- **Busca.** O cartão diz o que procura: "Procurando os lábios", "Procurando as sobrancelhas", "Procurando os
  olhos" em Sombra, Delineado e Fox eye, "Procurando a pele" em Blush, Contorno e Sardas.
- **Foco e brilho.** A vista vai até a boca em Batom, até as sobrancelhas em Sobrancelha, até olhos e
  sobrancelhas em Sombra, e até o rosto nas ferramentas que ficam na pele. A luz fria acende onde o pincel alcança.
- **Automático.** O efeito chega em meio segundo, no lugar de cada produto. O botão da ferramenta é o
  interruptor, como no resto do app.
- **Manual.** Pincel, borracha e o interruptor do limite, que difere do que o Automático preenche quando a mão
  precisa de mais espaço:

| Ferramenta | O pincel fica em | O Automático preenche |
| --- | --- | --- |
| Batom | Só nos lábios | Os lábios, sem os dentes e o escuro da boca |
| Dentes | Só nos dentes | Os dentes. Boca fechada não tem região, e o pincel fica livre |
| Blush | Só na pele | As maçãs, subindo um pouco rumo à têmpora |
| Sombra | Só nas pálpebras, por igual | A pálpebra, mais forte nos cílios e sumindo para cima |
| Delineado | Só em volta dos olhos: pálpebra, além do canto de fora e logo abaixo do olho, sem o olho | Um traço nos cílios de cima, fino no canto de dentro e mais grosso para fora, com uma asa curta |
| Fox eye | O mesmo de Delineado | Uma asa longa levantada rumo à ponta da sobrancelha, a linha de baixo no terço de fora, uma ponta no canto de dentro para baixo, e o canto de fora esfumado |
| Sobrancelha | Só nas sobrancelhas, com folga para engrossar ou alongar | Os fios, com as falhas preenchidas de leve |
| Contorno | Só na pele | Sob as maçãs, nas laterais do rosto e nas duas bordas da ponte do nariz, lado a lado, dos olhos até acima da ponta |
| Sardas | Só na pele | Nariz e alto das bochechas |

- **Foto real.** O contorno dos lábios é ajustado à cor da própria foto, numa linha limpa, e os fios vêm do brilho, porque
  o modelo escorrega em cabeça inclinada. Sem contraste, como batom da cor da pele, a forma volta a ser a do modelo.
- **Delineado.** Cor, Opacidade e Mistura, como as outras maquiagens, com quase preto em Multiplicar de fábrica. O traço é
  levado à linha escura dos cílios da foto, porque o modelo escorrega uns pixels e um traço fino mostra isso.
- **Fox eye.** Traço e Esfumado, cada um com cor e força. Uma máscara só guarda os dois: o esfumado vai até a metade, o
  traço por cima. No Manual uma passada esfuma e a segunda marca o traço. O esfumado fica só na pele. Para levantar o olho
  de verdade, a dica aponta para Formato do rosto, Olhos, Ângulo.
- **Olho coberto.** Atrás de óculos escuros a pálpebra não é pele, e o olho fica sem traço. Sem nenhum olho à vista, o aviso
  diz que não achou olhos e o pincel fica livre.
- **Sardas.** Tipo (Finas, Naturais, Marcantes), Quantidade, Tamanho, Variação e Opacidade. Os pontos caem soltos, juntando
  em umas partes e rareando em outras, e cada um tem forma, tamanho e cor próprios. A máscara diz quantos pontos cabem ali,
  não o quanto eles escurecem, então passar o pincel de novo traz mais pontos. O tamanho segue o rosto da foto.
- **Sem rosto.** Sem rosto, sem a região ou sem o detector, um aviso diz por quê e o pincel fica livre.

## Cabelo

Menu próprio na barra de grupos, entre Make e Formato do rosto, com Cor, Escurecer, Clarear, Contraste e Nitidez.
Cada uma segue o mesmo caminho dos olhos e dentes, com as palavras do cabelo.

- **Busca.** O cartão diz "Procurando o cabelo" e, depois dos rostos, "Achando os fios". Na primeira vez
  avisa cerca de 7 MB, ou menos de 1 MB se o detector de rostos já veio.
- **Brilho.** A luz fria acende sobre os fios, e a vista fica onde está.
- **Automático e Manual.** O Automático aplica nos fios achados numa etapa. O Manual traz pincel, borracha
  e "Só no cabelo".
- **Controles.** Cor tem a paleta e a intensidade. Escurecer e Nitidez têm intensidade. Clarear tem
  intensidade e "Dourado", o tom quente que o cabelo escuro mostra quando clareia. Contraste vai de macio a
  marcado, com zero no meio.
- **Ícones.** Paleta, lua, nascer do sol, círculo meio riscado e losango, na mesma grade de 24 px.

## Voltar ao original

- **Por menu.** "Zerar" aparece no fim da fila de ferramentas quando o menu tem algo a tirar. Tira as máscaras e
  os controles das ferramentas do menu, e também o que é só dele: manchas em Pele, controles e liquify em Formato do rosto, filtro e
  área em Filtros, ajustes e desfoque em Luz, recorte em Quadro. Um aviso diz que o desfazer traz de volta.
- **A foto toda.** Ícone no topo, ao lado do desfazer, apagado quando não há nada a tirar. Tira tudo num toque,
  sem pergunta: o desfazer, logo ao lado, traz tudo de volta se foi sem querer.

## Aumentar resolução

Uma foto pequena, de rede social ou de câmera antiga, ganha tamanho e detalhe. O modelo refaz fios, poros e
bordas: não é a foto esticada.

- **Na ferramenta.** Fica em Quadro, ao lado de Recorte. O painel diz o tamanho de agora e o que fica, um seletor
  2× e 4× quando os dois cabem, quanto deve levar neste aparelho e que os retoques entram na foto nova. O botão diz
  o aumento: "Aumentar 4×". No fim, a foto maior abre como uma foto nova, com a revelação de sempre, e o projeto de
  antes continua na lista, como estava.
- **Na exportação.** Uma chave "Aumentar resolução", desligada, entre o formato e o botão de salvar. Ligada, mostra
  o mesmo seletor e a linha do tamanho passa a dizer o tamanho final: "3000 × 3750 px, aumentada 2×". Só o
  arquivo cresce; a foto no editor não muda.
- **O limite, em palavras.** No máximo 20 MP, ou 8 MP num celular. Quando só 2× cabe, o painel diz quanto 4× daria
  e que o limite existe para a memória não acabar no meio. Quando nem 2× cabe, a chave some e fica só a frase.
- **Espera.** O cartão de progresso de sempre: baixar o modelo (só a primeira vez, e o tamanho só no celular),
  ligar o modelo, aumentar e guardar. Cada passo diz quanto falta, e "Cancelar" vale em todos, até a foto nova
  começar a abrir. Cancelar deixa tudo como estava e diz isso: "Parou. A foto continua como estava."
- **Enquanto isso.** A foto continua na tela, com zoom e ferramentas. O painel avisa que o que mudar durante o
  aumento fica no projeto de agora, porque a foto nova sai dos retoques do momento em que começou.
- **Com o Brincar.** Caretas e adesivos entram na foto maior como se veem. Na foto nova eles já são pixels: o
  adesivo não se arrasta mais, e o projeto de antes continua com eles editáveis.

## Filtros

Um menu sério, no lugar de Looks. Filtro só mexe em cor, grão e vinheta. Nada aqui muda o desenho de um rosto, e o
que brinca com a forma fica para outro menu. Um filtro de cada vez.

- **Sugestão.** No topo, um filtro escolhido pelo tom da foto, com a miniatura e o motivo em uma frase. Ela só
  sugere: nada muda na foto até o toque, e a pessoa escolhe outro quando quiser. O motivo diz o que o filtro alivia
  de fato, então nunca promete o que ele não faz.
- **Categorias.** Em linha, com Todos, Luzes e Favoritos na frente. A estrela de cada miniatura guarda o favorito.
- **Luzes.** A aba logo depois de Todos troca a grade pelos quatro filtros que refazem a luz da cena. Eles não são
  tabela de cor: leem a profundidade da foto. Um filtro e uma luz ficam juntos. Veja "Luzes" abaixo.
- **Intensidade.** Aparece com o primeiro filtro e vale para tudo que ele traz: cor, grão e vinheta.
- **No celular.** Os filtros correm em uma linha logo abaixo da foto, com a intensidade em seguida. Com um filtro
  ligado, a sugestão sai para dar lugar à intensidade, e volta quando ele sai.

### Como adicionar um filtro

Basta um arquivo em `src/presets/filters/`, com qualquer nome, terminado em `.json`. Nenhum código muda, nem o de
render. Ele entra no menu, na exportação e na sugestão sozinho.

```json
{
  "id": "novo",
  "name": "Novo",
  "category": "Sol",
  "grain": 10,
  "vignette": 12,
  "adjust": { "vibrance": 15 },
  "lut": { "ops": [{ "op": "warm", "t": 0.2 }, { "op": "saturate", "k": 1.05 }] }
}
```

- `id` e `name` não se repetem. O nome é da casa: nunca o nome ou a marca de um filtro de outro app. Os testes
  conferem isso numa lista conhecida.
- `category`: uma nova entra no fim do menu. A ordem das conhecidas fica em `CATEGORY_ORDER`, em `presets/luts.ts`.
- `lut`: ou uma receita, com `ops` em ordem (`curve`, `rgbCurves`, `fade`, `saturate`, `warm`, `split`, `hueBand`,
  `mono`, descritas no tipo `OpData`), ou uma tabela medida, com `size` e `table`, que é o que o script de réplica
  escreve.
- `grain` (0 a 100) e `vignette` (-100 a 100) são opcionais e têm as escalas do painel Ajustes.
- `adjust` é opcional e tem as escalas do painel Ajustes, menos Nitidez, Granulação e Vinheta.
- `suggest: false` deixa o filtro fora da sugestão. Serve para visual forte, que é escolha da pessoa.

### Como replicar um filtro de fotos antes e depois

```bash
npm run replicate -- --pair antes.jpg depois.jpg --holdout antes2.jpg depois2.jpg --id novo --name "Novo" --category "Sol"
```

O script alinha as fotos, ajusta uma tabela 3D, mede curva de tom, grão e vinheta e testa o resultado no par separado.
Mais de um `--pair` cobre mais cores. Tudo roda na máquina. Por padrão ele escreve em `.tmp/replica/`, fora do
repositório, o arquivo do filtro e um relatório. Depois é ler o relatório e copiar o `.json` para
`src/presets/filters/`. Só esse arquivo entra no repositório: nunca as fotos.

- **Erro de cor.** Delta E 2000 nas fotos do ajuste e no par separado. O do par separado é o que vale. Até 2 é
  difícil de ver lado a lado.
- **Efeito local.** O relatório avisa quando parte da foto muda por conta própria: luz só no rosto, ou pele alisada.
  Uma tabela global não faz isso, e o filtro sai sem esse efeito. O par ainda serve, mas o resultado vai parecer mais
  fraco que o original.
- **Limites.** A tabela só aprende as cores que as fotos mostram. O resto é extrapolado, e o relatório diz quanto
  do cubo foi coberto. Luz local num rosto cuja cor não aparece em mais nenhum lugar da foto passa por efeito global.
  Grão fino não dá para separar da compressão se uma das fotos foi redimensionada, então ele pode sair menor que o
  real, e vinheta fraca em foto escura também.

`npm run replicate:validate -- <pasta de fotos>` repete a prova: aplica filtros conhecidos às fotos, entrega só os
resultados ao script e compara o que volta com o que entrou.

## Filtro em um rosto

Depois de escolher um filtro, o painel pergunta onde ele vale: "Foto toda" ou "Escolher rosto".

- **Primeira vez.** O cartão de progresso mostra o download real do detector e avisa que acontece uma
  vez só e que a foto não sai do aparelho. Nas seguintes, só "Procurando rostos".
- **Anéis.** Um anel oval em cada rosto, nunca menor que um dedo. Um toque escolhe. O filtro continua
  na foto toda até esse toque, e `Esc` volta atrás. Os anéis acompanham zoom, recorte, giro e liquify.
- **Retoque.** Escolhido o rosto, a foto passa a aceitar pincel e borracha, e "Borda" controla a
  suavidade. "Trocar rosto" mostra os anéis de novo.
- **Sem rosto, ou sem detector.** O aviso diz o que fazer e o pincel já está na mão. "Pintar a área"
  leva ao mesmo lugar quando o rosto certo não ganhou anel.

O detector erra de dois jeitos que a interface assume: pode pôr anel em uma mão, que a pessoa
simplesmente não toca, e pode deixar passar rosto de perfil, que ela pinta.

## As abas

Cinco abas ficam sempre à vista: Glow na Hora, Do Meu Jeito, Filtros, Foto e Brincar. No celular são a última
fileira da tela, onde o polegar alcança; no computador, o trilho da esquerda. Cada aba é uma entrada em
`src/ui/paths.ts`, e todas editam o mesmo documento, então trocar de aba não perde nada. A foto não pergunta nada
ao abrir: ela já abre numa aba, e as outras estão a um toque.

- **Onde a foto abre.** Uma foto nova abre na última aba que a pessoa usou, e na primeira vez no Glow na Hora,
  onde um toque já muda a foto. Um projeto com edição reabre na aba do que ele tem: Brincar se só tem Brincar,
  Glow na Hora se está num look, Filtros se só tem filtro ou luz, Foto se só tem ajuste, desfoque ou recorte, e
  Do Meu Jeito no resto.
- **Glow na Hora.** O menu mostra looks, não ferramentas. Um toque aplica no rosto todo, numa etapa do
  desfazer, e tira as máscaras que o automático pôs para o look anterior. O que foi pintado à mão fica. Um
  segundo toque tira o look. O look aceso é lido do documento, então acompanha o desfazer. Se os ajustes do
  look mudarem à mão, ele deixa de aparecer aceso.
- **Do Meu Jeito.** O rosto, ferramenta por ferramenta: Pele, Olhos, Make, Cabelo e Formato do rosto. Os cinco
  menus são uma fileira de nomes logo acima das abas, e um ponto âmbar no nome diz que aquele menu tem retoque na
  foto. Na fileira, Formato do rosto aparece como "Formato".
- **Filtros.** Cor e clima na foto toda. Entre as categorias fica a aba Luzes: quatro filtros que refazem a luz
  da cena. Veja "Luzes" abaixo. Os filtros moram só aqui: o menu Filtros que repetia a aba dentro das
  ferramentas saiu.
- **Foto.** O que vale para a foto inteira: Ajustes, Desfoque, Recorte e Aumentar resolução, lado a lado, sem
  fileira de menus. "Zerar" tira ajuste, desfoque e recorte numa etapa.
- **Brincar.** Caretas e adesivos, longe do retoque. Veja abaixo.
- **Uma fileira em cima da outra.** No celular, de baixo para cima: abas, menus, ferramentas, controles. Cada
  fileira fica logo acima da que manda nela, então o caminho até um controle é uma linha reta para cima. No
  computador, abas à esquerda, e menus, ferramentas e controles no painel da direita, nessa ordem.
- **O que acende.** A aba e o menu à vista ficam em papel, com um traço sobre a aba no celular. O âmbar continua
  só na ferramenta em uso, na chavinha de efeito e no ponto de um menu com retoque.
- **Tocar na aba à vista.** Reabre o painel recolhido, e mais nada.
- **Looks.** Natural, Glow, Editorial, Domingo, Retrato P&B, Retrato, Luz de Janela, Luz de Vela, Fim de Tarde e
  Olhar. Precisam cair bem em qualquer rosto, então nenhum põe cor na boca. A miniatura mostra a cor do look nesta
  foto, na intensidade certa.
- **Looks com luz.** Retrato, Luz de Janela, Luz de Vela e Fim de Tarde também mexem na luz do rosto e no que
  está atrás da pessoa. Veja "Looks com luz" abaixo.
- **Avisos.** Boca fechada deixa Dentes de fora, e o aviso diz isso. Sem rosto ou sem detector, entra só a
  cor do look e o aviso diz por quê. Sem detector, um segundo toque tenta de novo em vez de tirar o look.
- **Cartões de gesto.** Vêm ao entrar numa aba pela primeira vez, e a aba sem pincel não ensina a pintar.

## Brincar

A aba das brincadeiras: caretas no rosto e adesivos. Fica longe do retoque. Nada daqui
entra nos números, no campo ou nos limites do Formato do rosto e do Liquify, e o menu não mostra ferramenta nenhuma
do retoque.

- **Caretas.** Um controle por efeito, de 0 a 100, no rosto escolhido: Olhão e Olhinhos, Narigão e Narizinho, Bocão
  e Boquinha, Sorrisão, Bochechas de esquilo e Cara de peixe, Queixão e Testão, Esticado e Achatado, e Cabeção. Os
  que mexem na cabeça inteira ou numa ponta do rosto (Queixão, Testão, Esticado, Achatado e Cabeção) pedem a
  separação da pessoa quando saem do zero: a cabeça vai por cima do corpo e do fundo, que ficam. Sem ela, o que está
  em volta da cabeça mexe junto, e o painel diz isso.
- **Caretas prontas.** Caricatura, Bebê, Alien e Palhaço, em botões acima dos controles. Um toque põe os números
  delas nos controles e zera os outros, numa etapa só do desfazer. O botão da que está no rosto fica aceso, e um
  segundo toque nele tira tudo. Mexer num controle depois apaga o botão, porque os números já não são os dela.
- **Adesivos.** Uma grade em quatro abas (Óculos, Cabeça, Rosto, Em volta), com a arte de cada um. Um toque põe o
  adesivo no rosto escolhido, no lugar dele. Arrastar move. Dois dedos, a alça do canto ou a rodinha do mouse giram e
  mudam o tamanho. O "x" na moldura tira. A moldura só aparece na tela.
- **Vários adesivos.** O último posto fica por cima. A fila "Na foto" do menu mostra todos, de baixo para cima: um
  toque escolhe, mesmo um que está escondido debaixo de outro, e "Trazer para frente" põe o escolhido por cima.
- **Segue o rosto.** O adesivo guarda o lugar na foto como foi aberta, e as deformações, de brincadeira e de
  verdade, levam ele para onde o rosto foi. Óculos num Cabeção crescem com a cabeça.
- **Desfazer.** Cada gesto é uma etapa: soltar um controle, pôr, arrastar, girar ou tirar um adesivo. "Zerar
  Brincar" tira tudo numa etapa, e "Voltar ao original" também tira o Brincar.

### Como o campo se junta ao do retoque

Um ponto da foto vai primeiro pelo campo do Brincar e dali pelo campo do retoque (`develop.frag`). A brincadeira
dobra o rosto como o retoque deixou. Com o campo do Brincar vazio, nenhuma leitura muda, e o resultado do retoque
sai igual, pixel por pixel, como o e2e confere. A parte que move uma cabeça sozinha leva a cabeça para um lado e
corpo e fundo para o outro, como a do Tamanho da cabeça, com as mesmas placas e o mesmo preenchimento.

### Como as caretas se somam

Uma careta depois da outra, na ordem do menu, que é a de `src/core/fun/effects/index.ts`: primeiro as partes
pequenas (olhos, nariz, boca), depois as bochechas, depois o comprimento do rosto (Queixão, Testão), por último a
cabeça inteira (Esticado, Achatado, Cabeção). Cada uma dobra a foto como as de antes deixaram e lê o rosto ali: os
pontos do detector passam pelas anteriores antes de a próxima medir o rosto. Um narigão cresce junto com a cabeça
em que está, e o Cabeção cresce o queixo comprido inteiro. Deformações que nunca dobram, uma depois da outra,
também nunca dobram, o que somar não garantiria.

O campo do Brincar não tem a parte que desliza os lábios sobre os dentes, que pediria mais uma textura no
`develop.frag`. O Bocão então aumenta a boca inteira, lábios e dentes juntos, por igual: os dentes crescem e não
esticam.

### Como adicionar uma careta

Um arquivo em `src/core/fun/effects/`, e uma linha em `src/core/fun/effects/index.ts`, que dá a ordem do menu. Nada
mais muda: menu, campo, workers, desfazer, projeto salvo e exportação pegam sozinhos.

```ts
import { magnify } from '../kit';
import type { FunEffect } from '../types';

export const narigao: FunEffect = {
  id: 'narigao', // vai para o projeto salvo: nunca muda
  label: 'Narigão',
  note: 'Um nariz de palhaço.',
  pieces(read, strength) {
    const tip = read.face.parts.marks?.noseTip;
    if (!tip || strength <= 0) return [];
    return [magnify(read.flat(tip), read.frame.halfWidth * 0.5, 0.5 * strength)];
  },
};
```

- `pieces(read, strength)` recebe um rosto e a força de 0 a 1, e devolve pedaços de deformação. Medidas em fração do
  lado maior da foto. `read.face` tem os pontos do detector, `read.frame` o eixo, o comprimento e a largura do rosto,
  e `read.flat` passa um ponto do detector para essas medidas.
- Um pedaço diz, para cada ponto, de onde ler a foto: `add(x, y, out)` soma em `out`. `x`, `y` e `reach` dizem até
  onde ele alcança. Deve chegar a zero sem degrau na borda e não dobrar: o ponto lido anda sempre para o mesmo lado
  ao longo de uma linha. O teste `neverFolds` em `tests/unit/fun.test.ts` serve para conferir.
- `alone(x, y)`, de 0 a 1, é a parte do pedaço que move a cabeça sozinha, sem o corpo. Com ela, marque
  `layered: true`, e o menu pede a separação da pessoa. Veja `growHead` em `src/core/fun/kit.ts`.
- `kit.ts` tem `magnify`, `growHead`, `eyesOf` e `middleOf`. `warps.ts` tem o resto das caretas: `zoom` (um oval
  que cresce por igual até perto da borda), `bulge` (cresce ou encolhe com a curva do `magnify`), `slide` (empurra
  um pedaço), `lengthen` (alonga uma ponta do rosto), `reshapeHead` (muda as proporções da cabeça), `lineMap`, e
  `mouthOf`, `noseOf`, `cheeksOf` e `browTop`. Cada um diz no comentário por que nunca dobra. Uma ajuda que só um
  efeito usa fica no arquivo dele, para duas sessões não mexerem no mesmo arquivo.
- O lugar da careta na lista é a ordem em que ela entra. Ponha uma careta de parte pequena antes das de rosto e
  de cabeça.
- `tests/unit/fun-effects.test.ts` confere toda careta do registro sozinha: nada a zero, nenhuma dobra a 50 e a
  100, de frente e inclinado, no rosto e no corpo, e que 100 mexe mais que 50. Um teste dela diz para que lado os
  pontos andam.
- Uma careta pronta é uma linha em `src/core/fun/combos.ts`, só com números das caretas do registro.
- Cada efeito tem o seu limite dentro de `pieces`. Nenhum passa pelos limites do Formato do rosto.

### Como adicionar um adesivo

Um arquivo em `src/core/fun/stickers/`, com arte feita no projeto, e uma linha em
`src/core/fun/stickers/index.ts`, que dá a ordem da grade.

```ts
import type { StickerDef } from '../types';

import { onHead } from './spots';

const W = 240;
const H = 160;

export const coroa: StickerDef = {
  id: 'coroa', // vai para o projeto salvo: nunca muda
  label: 'Coroa',
  group: 'cabeca', // a aba da grade
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">…</svg>`,
  aspect: H / W,
  // 66% da largura da cabeça, com o meio da base da arte (0.5, 146/160) um pouco abaixo do topo do crânio.
  anchor: (read) => onHead(read, 0.66, H / W, 0.5, 146 / H, 0.1),
};
```

- `svg` é um documento SVG inteiro, com `viewBox`, sem texto, fonte, imagem, script, estilo ou endereço de fora. Um
  `url(#…)` só pode nomear um gradiente do mesmo arquivo. Nunca arte de terceiros, marca, personagem ou emoji de um
  conjunto pronto. O teste do registro confere isso e que `aspect` é a altura sobre a largura do `viewBox`.
- `group` é a aba: `oculos`, `cabeca`, `rosto` ou `volta`. Os nomes e a ordem das abas ficam em `STICKER_GROUPS`.
- `anchor(read)` diz onde ele entra num rosto: o meio, a largura e o giro em radianos, nas medidas do rosto. Null
  quando falta o que ele precisa, e ele vai para o meio do rosto.
- `stickers/spots.ts` tem os lugares prontos. Cada um prende um ponto da arte, em frações da largura e da altura, a
  um ponto do rosto, girado como a linha dos olhos:
  - `onEyes(read, span, aspect, fy)`: óculos, com as lentes a `span` larguras da arte uma da outra.
  - `onHead(read, share, aspect, fx, fy, sink)`: chapéus e orelhas, a `share` da largura da cabeça, com o ponto
    `fx, fy` a `sink` comprimentos do rosto abaixo do topo do crânio. O topo do crânio fica 0,3 comprimento acima do
    começo do contorno do detector, sobre o meio do contorno de lado a lado, que fica sobre o crânio mesmo com a
    cabeça virada. Cabelo alto não entra na conta.
  - `aroundHead(read, radius, aspect, fx, fy)`: arte em anel em volta da cabeça.
  - `overLip`, `noseOf`, `cheeksOf`, `lowerLidOf` e `pin` para o resto.
- `stickers/shapes.ts` tem coração, estrela, brilho, o anel em volta da cabeça e `twice`, que espelha um lado.
- `tests/unit/stickers.test.ts` confere cada adesivo num rosto inteiro, inclinado, maior e numa foto larga.
- A arte é desenhada na hora no tamanho que tem na tela ou no arquivo, em potências de 2 de 64 a 4096 pixels, então
  fica nítida na exportação em resolução total.

## Luzes

Filtros que mudam a luz da cena, não só a cor: um flash que acende a pessoa e apaga o fundo, uma lâmpada atrás
dela, uma noite de néon. São quatro: Néon, Contraluz Dourado, Brasa e Flash Analógico. Ficam na aba Luzes dos
Filtros, entre as categorias. O filtro cuida da cor e
a luz cuida da cena, e os dois podem estar na foto ao mesmo tempo, com um look por cima.

- **Aba.** Luzes vem logo depois de Todos. Um ponto na aba diz que há uma luz na foto, mesmo com outra aba à vista.

- **Um toque.** O primeiro toque numa luz lê a cena da foto, com o cartão de progresso, e põe a luz. Dali em
  diante trocar de luz é na hora. Um segundo toque na luz acesa tira.
- **Primeira vez.** A leitura baixa dois modelos do próprio site, 59 MB no fio. O cartão diz o tamanho no celular.
  A foto não sai do aparelho.
- **Quadrinhos.** Antes da leitura, cada um mostra duas cores: a da pessoa e a do fundo naquela luz. Depois, a
  própria foto, em volta do rosto, com a luz.
- **Intensidade.** Um controle de 0 a 100 embaixo das luzes, que aparece com a luz. A escolha fica quando se
  troca de luz.
- **Luz de um look.** Se a foto está com a luz de um look do Glow na Hora, a aba diz isso, com o botão "Tirar a
  luz". Uma luz daqui entra no lugar dela.
- **Desfazer.** Pôr, trocar, tirar e soltar o controle são uma etapa cada. "Voltar ao original" também tira a luz.
- **Sem ninguém na foto.** A luz entra do mesmo jeito, e cai no que está mais perto da câmera.
- **Projeto salvo.** Abre com a luz, já na aba Luzes, sem ler a cena de novo. Uma luz que saiu do site não abre.

### Como a luz é feita

Uma luz de verdade não sabe o que é pessoa e o que é fundo: ela cai mais forte no que está perto dela. Por isso a
foto ganha uma cena, uma vez (`src/core/light/scene.ts`), feita de quatro leituras:

| Leitura | De onde vem | Para quê |
| --- | --- | --- |
| Profundidade | Depth Anything V2 Small, `depth_anything_v2_small.onnx` | Onde a luz cai e onde ela se perde |
| Recorte da pessoa | MODNet, `modnet.onnx`, levado depois para as cores da foto | Qual lado de uma borda é a pessoa, com a borda mole do cabelo |
| Pele e cabelo | Os dois separadores que o site já serve | Exposição e cor próprias, e o preenchimento das sombras da pele |
| Rosto | O detector de rostos | A profundidade em que a luz é mirada, e onde fica a lâmpada de trás |

Os dois modelos rodam num worker (`scene.worker.ts`, chamado por `src/ui/scenemodels.ts`): a profundidade no
WebGPU quando há, e o recorte sempre no WASM. A profundidade é guardada com a pessoa em 1: metade é duas vezes
mais longe, e acima de 1 é mais perto que ela.

A cena vai para a placa em duas texturas. Uma de bytes: recorte, pele, cabelo e quantos pontos a pele em volta
está da média da pele. Uma de meio float: a profundidade do lado da pessoa, a profundidade do outro lado, e o
recorte borrado pouco e muito. Cada lado da borda guarda a própria profundidade, e o recorte diz de que lado um
ponto está. É isso que deixa a borda da luz em cima da borda da foto, sem faixa clara em volta do cabelo.

O passe `light.frag` roda depois da revelação e antes dos adesivos, e lê a foto revelada e as duas texturas:

1. **Queda.** A exposição vai da de longe para a de perto conforme a profundidade, e sobe mais no que está à
   frente da pessoa, como a mão estendida num flash. Lâmpadas do fundo podem guardar o brilho.
2. **Cor.** Saturação e cor de longe e de perto, as duas cores do néon, e a pele por cima: exposição, cor e
   preenchimento das sombras.
3. **Lâmpada de trás.** Um clarão no que está em volta da pessoa, mais forte perto da lâmpada, que entra poucos
   pixels nela. No cabelo, os fios mais claros que a vizinhança acendem, um pouco para dentro da borda.
4. **Filme.** Contraste, pé e ombro.
5. **Câmera.** Vazamento de luz, vinheta e grão. Seguem o quadro depois do recorte.

A intensidade mistura o resultado com a foto de antes.

### Como adicionar uma luz

Uma luz é um arquivo em `src/core/light/lights/` e uma linha em `index.ts`. Nada mais muda.

```ts
import type { MenuLight } from '../types';

export const brasa: MenuLight = {
  id: 'noite-de-festa',
  label: 'Brasa',
  note: 'O fundo vira noite e a pele ganha luz quente, de brasa.',
  swatch: ['#d99a62', '#0d0f16'],
  recipe: {
    fall: { lo: 0.1, hi: 0.98 },
    far: { ev: -1.16, level: 0.155, adapt: 0.8, sat: 0.58, tint: [1.467, 0.914, 0.474] },
    near: { ev: -0.1, close: -0.15, hair: 0.6, level: 0.208, adapt: 1, sat: 1.2 },
    skin: { ev: 0.15, sat: 0.94 },
    film: { gamma: 1.42, black: 0.199, knee: 0.25, vignette: 0.45, grain: 0.22 },
  },
};
```

- `id` vai para o projeto salvo: um que já saiu nunca muda de nome. Brasa saiu como Noite de Festa, e o id ficou.
- `swatch` são as duas cores do quadrinho antes da leitura: a pessoa e o fundo.
- Cada parte da receita que fica de fora não mexe em nada. Os campos estão em `src/core/light/types.ts`.
- `fall` são as duas profundidades entre as quais a luz chega. Abaixo de `lo` um ponto está longe.
- `ev` é exposição em pontos. `level` é o brilho que aquela parte tinha na foto do par, em luz linear, e `adapt`
  quanto a receita segue uma foto diferente. `only` faz ela seguir num sentido só, e `limit` segura quantos pontos.
- `lamp` põe uma lâmpada atrás da pessoa. O lugar e o alcance são em tamanhos de rosto, para a luz ter a mesma cara
  em foto de perto e de longe.

### Como tirar os números de um par

1. Alinhe o alvo ao original e marque a interface do print, que fica fora de toda conta.
2. Leia a profundidade e o recorte do original com os dois modelos.
3. Ajuste os números da receita para a foto relida ficar perto do alvo, comparando as duas borradas: o alvo foi
   redesenhado, e o que conta é a luz e a cor. Compare também a distribuição de brilho, ou o ajuste sai sem
   contraste.
4. Meça o grão do alvo nas partes lisas e ponha o mesmo.
5. Aplique pelo app na foto de antes e meça na imagem inteira: SSIM, ΔE2000 e LPIPS. Olhe o resultado ao lado do
   alvo, em tamanho cheio, na borda do cabelo, na pele e no fundo.
6. Aplique em fotos que não são do par. Uma receita boa num par só pode estourar a pele ou desenhar uma borda
   noutra foto.

As fotos dos pares mostram pessoas reais e não entram no repositório: os scripts e as folhas de comparação ficam em
`.tmp/`.

### Looks com luz

Um look do Glow na Hora pode trazer uma luz própria. Ela usa a mesma cena e o mesmo passe das Luzes, com outra
intenção: é retoque, não uma cena nova. Por isso nenhum menu mostra essas luzes. Elas ficam em
`src/core/light/looklights.ts`, e o look aponta para uma pelo campo `light` da receita, em
`src/presets/recipes.ts`.

| Look | Luz | O que a luz faz |
| --- | --- | --- |
| Retrato | `look-retrato` | O fundo recua de 0,2 a 0,55 ponto e perde um pouco de cor, as sombras da pele aliviam, e um rosto escuro sobe |
| Luz de Janela | `look-janela` | Luz macia na pele: sombras preenchidas e um rosto escuro sobe até 0,8 ponto. O lugar fica como está |
| Luz de Vela | `look-vela` | O lugar baixa de 0,5 a 1 ponto e esquenta, a pele ganha luz quente, e a foto ganha uma vinheta leve |
| Fim de Tarde | `look-dourado` | Tudo mais quente, o lugar um pouco mais que a pessoa |

- **Só onde precisa.** A cena mede o brilho da pele e do fundo. Com `only: 'up'` a pessoa só sobe: um rosto já
  claro fica como está. Com `only: 'down'` o fundo só desce: um fundo já escuro fica. `limit` segura o quanto.
- **Sem cara de filtro.** Nada de grão, vazamento de luz ou preto esmagado, e nenhuma parte anda mais que um ponto
  e meio. Um teste confere.
- **Um toque.** O primeiro look com luz lê a cena, com o cartão "Lendo a luz da foto", e baixa os dois modelos se
  ainda não vieram. Os outros looks não leem a cena.
- **Luz do look.** Com o look aceso, um controle de 0 a 100 dá o quanto da luz aparece. O look continua aceso.
- **Troca.** A luz entra e sai com o look, na mesma etapa do desfazer. Um look sem luz tira a luz do look
  anterior e deixa uma luz de Luzes no lugar. Um look com luz toma o lugar de uma luz de Luzes.
- **Sem o leitor de profundidade.** O look entra sem a luz, o aviso diz por quê, e outro toque tenta de novo.

Para um look novo com luz: escreva a luz em `looklights.ts`, com um id que comece com `look-`, ponha na lista
`LOOK_LIGHTS`, e aponte o look para ela. Depois olhe o look nas fotos reais, inteiro e de perto na borda do cabelo.

## Montagem

Várias fotos que saem juntas: um carrossel, uma colagem ou uma faixa contínua. A montagem tem uma tela só dela, a
mesa, com a mesma cara do editor: os slides no meio, e embaixo a fila de fotos, os controles, os nomes dos
controles e três abas, uma para cada jeito de montar. Trocar de jeito não perde nada: são as mesmas fotos, na
mesma ordem.

- **Entrar.** "Várias fotos" na tela inicial, soltar mais de uma foto em qualquer lugar, ou "Montar carrossel ou
  colagem com esta foto" na folha de exportar, que leva a foto do editor com o retoque. Até 10 fotos. Uma foto só
  também monta: inteira num formato de feed, ou cortada em slides.
- **Carrossel.** Uma foto por slide, lado a lado como no feed, com um pouco do slide vizinho à vista. Cada foto
  preenche o slide ou aparece inteira; inteira, o fundo é a própria foto desfocada ou uma cor.
- **Colagem.** Todas as fotos numa imagem. Os modelos saem do número de fotos e do formato: fileiras, colunas, e
  uma foto maior ao lado das outras. Uma foto sozinha na fileira é a maior. Modelo que deixaria uma tira fina
  não aparece.
- **Contínuo.** Uma faixa só, cortada em slides, com uma linha tracejada âmbar em cada corte e o número de cada
  slide. Os modelos Escada, Onda e Tijolos dão larguras diferentes às fotos, para o corte cair no meio de uma
  foto e não entre duas: é isso que faz a foto continuar no próximo slide. "Slides" diz em quantos a faixa é
  cortada. Uma foto só é cortada em quantos slides o formato dela enche, e nunca em menos de dois.
- **Formato.** Retrato 4:5, Quadrado 1:1, Clássico 3:4, Story 9:16 e Paisagem 16:9. Vale para todos os slides.
- **Moldura.** Na colagem e no contínuo: espaço entre as fotos, cantos e cor do fundo. O espaço entre duas fotos
  é o mesmo que entre uma foto e a borda.
- **Enquadrar.** A foto se arrasta dentro do lugar dela e para na borda: nunca sobra buraco. Dois dedos ou a
  roda do mouse aproximam, em volta do ponto tocado, e "Aproximar" faz o mesmo sem gesto. Com o mouse e na
  colagem, arrastar já move a foto. No carrossel e no contínuo, o dedo desliza os slides, como no feed, até um
  toque segurar uma foto: ela ganha um contorno âmbar e o aviso "Arraste para enquadrar", e "Pronto" ou um toque
  fora solta.
- **A fila de fotos.** As fotos na ordem em que saem, com o número de cada uma. Um toque escolhe, e os botões da
  foto escolhida são Retocar, mover para antes, mover para depois e tirar. O "+" no fim traz mais fotos.
- **Retocar.** Abre a foto no editor, com tudo que o editor tem. A barra mostra "2/5" com setas para a foto
  vizinha, e "Pronto" no lugar de Exportar: os arquivos saem da mesa, de todas as fotos. Ao sair, a foto guarda
  uma cópia de si mesma com o retoque, em tamanho total, e é essa cópia que a montagem mostra e exporta.
- **Um filtro em todas.** Com um filtro na foto escolhida, "Usar o filtro desta foto em todas" passa o mesmo
  filtro, na mesma intensidade, para as outras, com o cartão de progresso contando as fotos. Cada uma fica com o
  retoque que já tem. Foto com o formato do rosto mexido fica como estava, e o aviso diz quantas. "Desfazer o
  filtro em todas" devolve a cada foto o que ela tinha. Sem filtro na foto, uma frase diz de onde ele vem.
- **Tirar uma foto.** Ela sai da montagem e desfazer traz de volta. Ao fechar a mesa, a foto que saiu com
  retoque volta para "De onde parou", e a que saiu sem retoque sai do aparelho.
- **Desfazer.** Cada mudança é uma etapa: um arrasto, uma volta da roda, um controle solto, uma troca de modelo.
- **Prévia.** Os slides como chegam no feed: um por vez, deslizando para o lado, com os pontos embaixo. Abre no
  slide que estava à vista.
- **Exportar.** Formato, qualidade e largura do slide: 1080 px, que é o que o feed mostra, 1440 ou 2160. Os
  slides acendem um a um, como a miniatura da exportação de uma foto. Onde o aparelho compartilha arquivos, o
  botão é "Compartilhar", com os slides em ordem; nos outros, um zip desce sozinho, com os arquivos numerados.
  Um toque num slide baixa só ele. Uma colagem é um arquivo só, sem zip.
- **Na tela inicial.** A montagem aparece em "De onde parou" como uma pilha, com o número de fotos. As fotos dela
  não aparecem uma a uma.

### Como a montagem é feita

`src/core/post/layout.ts` é só número: onde cada foto fica e que parte dela aparece. Um lugar é um retângulo em
slides de largura e alturas de slide, então um lugar do contínuo que cruza um corte aparece nos dois slides, cada
um com a sua parte. `src/core/post/draw.ts` desenha um slide num canvas 2D, do mesmo jeito na mesa e no arquivo.
O fundo desfocado é a foto encolhida a 36 pixels e esticada de volta em dois passos, sem filtro de canvas, que
nem todo navegador tem.

Cada foto da montagem é um projeto como os outros, que diz de qual montagem é (`post`) e guarda a cópia com o
retoque (`print`). A montagem guarda a ordem, o enquadramento de cada foto e a moldura, no armazenamento `posts`
do mesmo banco. A mesa desenha com fotos de até 1920 px, ou 1280 num celular; na exportação cada foto é decodificada
no tamanho em que é desenhada, um slide por vez na memória.

O filtro em todas é a única parte que usa o motor do editor fora do editor (`src/ui/post/spread.ts`): cada foto é
aberta num motor próprio, sem tela, com o retoque dela, pelo mesmo `restoreProject` que abre um projeto, recebe o
filtro e sai com uma cópia nova.

## Foto 3x4

Uma tela só para a foto de documento, fora do editor, aberta pela tela inicial ou pelo endereço `/3x4`.

- **Celular.** De cima para baixo: o título com "A foto não sai do aparelho", os formatos em fichas, a foto no
  quadro do formato em toda a largura, até 60% da altura da tela, e o painel com os controles, os avisos e
  as ações. A página rola em vez de encolher a foto. Antes da foto, tudo cabe numa tela, e o quadro vazio também
  abre a escolha da foto. O botão da folha mostra uma folha em miniatura e o número de cópias, e abre a folha grande
  por cima, com como imprimir e o botão de baixar.
- **Computador.** A foto grande à esquerda e, à direita, numa coluna de 400 px, os formatos, a prévia da folha, os
  controles de aproximar e girar, os avisos e as ações. "Escolher foto" vem antes de "Usar a câmera".
- **Quadro.** A foto aparece no tamanho do formato, com um oval tracejado onde vai o rosto enquanto ela se move.
  Pronta a foto, o oval some, para não parecer parte dela. Antes da foto, o oval convida a tirar ou escolher uma.
- **Controles.** Aproximar, girar (no celular, dois botões de 1°) e, só depois que a pessoa mexe, "Centralizar". Ficam
  logo abaixo da foto, nunca por cima dela.
- **Trabalho.** A foto aparece logo; o fundo novo entra por cima num esmaecer quando o recorte acaba, e o
  enquadramento desliza até o lugar. Uma barra fina mostra o progresso do primeiro download e quanto falta, e as
  dicas ficam à mostra enquanto isso.
- **Movimento.** Só `transform` e `opacity`, de 150 a 450 ms. As cópias da prévia da folha entram uma depois da
  outra. Com `prefers-reduced-motion`, nada anima.
- **Avisos.** Todos à mostra, um por cartão, com o que fazer, em letra de 15 px. O que um órgão pode recusar (roupa
  desenhada, olho vermelho, boca aberta, olhos fechados) tem borda e oferece a ação: "Tirar outra foto" ou "Corrigir
  olho vermelho". Sem avisos: "Tudo certo". Sem rosto, o motivo fica logo acima dos botões de baixar, desligados.
- **Depois de baixar.** Um cartão diz onde o arquivo está naquele aparelho e, para a folha, como pedir a impressão.

## Layout

Mobile primeiro. A tela é a foto.

- **Celular**: barra superior mínima (voltar, voltar ao original, desfazer, refazer, comparar, exportar).
  Embaixo, as abas; acima delas os menus da aba, as ferramentas e, ao escolher uma ferramenta, uma folha curta
  com os controles. A foto continua visível. Um dedo pinta, dois dedos movem e dão zoom.
- **Desktop (≥ 900px)**: abas em um trilho à esquerda, e menus, ferramentas e controles no painel da direita. A
  foto fica no centro. Roda do mouse dá zoom, espaço arrasta, atalhos cobrem o restante.

## Voz

Português do Brasil, informal, frases curtas, um pouco de humor e nenhuma condescendência.
Fala de foto e de luz, não de "beleza" nem de defeitos da pessoa. Evita "corrigir seu rosto":
prefere "dar uma luz", "acertar", "deixar respirar".

Exemplos:

- Tela inicial: "Solta a foto aqui." e "Nada sai do seu aparelho. Nem um pixel."
- Abrindo: "Preparando o laboratório", "Lendo a foto", "Abrindo a foto", "Revelando", "Pronta"
- Soltando: "Pode soltar." e "Isso não é uma foto."
- Exportação: "Prontinho. Tá na sua pasta."
- Erro de arquivo: "Não consegui abrir esse arquivo. Tenta um JPG, PNG ou WebP?"
- Sem WebGL2: "Este navegador não acende a luz: falta WebGL2."
- Escolher rosto: "Toque no rosto que recebe o filtro." e "Não achei rosto nesta foto. Pinte a área com o pincel."
- Tom no lugar: "Esta foto já está com o tom no lugar. Os controles seguem à mão."

## Acessibilidade

- Contraste AA em todo texto. Foco visível com anel de 2px na cor `--safe`.
- Controles com rótulos, `role="slider"` nativo via `input[type=range]`, ordem de tabulação lógica.
- Alvos de toque de pelo menos 44px.
- Todas as ações principais têm atalho e são alcançáveis por teclado.
