# Lumi Nails: landing page 3D

Landing page de uma marca **fictícia** de manicure. O destaque é um frasco de esmalte em 3D que cai em câmera lenta, gira e acompanha as quatro seções conforme a rolagem.

- `index.html`: a página inteira (HTML, CSS e JavaScript no mesmo arquivo).
- `assets/product.glb`: frasco 3D (vidro, esmalte, tampa com pincel, rótulo "Lumi" e gotas). Tem 191 KB, com compressão Meshopt e textura WebP.
- `assets/props.png`: sprite 1024 × 1024 transparente com quatro fotos reais recortadas (pincel, lixa, mãos com unhas esmaltadas e gota).
- `assets/fallback.webp`: imagem estática do frasco, usada se o WebGL ou o GLB falharem.
- `assets/fonts/`: Sour Gummy 900, Kaushan Script 400 e DM Sans variável, em WOFF2, com as licenças OFL.

## Como rodar

O GLB é carregado por `fetch`, então a página precisa de um servidor. Aberta direto do disco (`file://`), ela mostra a imagem de reserva no lugar do 3D.

```powershell
npm install
```

```powershell
npm run dev
```

Depois, abra <http://127.0.0.1:5173>. three.js e Lenis vêm do jsDelivr, então é preciso internet.

## Onde editar

| O quê | Onde |
|---|---|
| WhatsApp, mensagem, Instagram, endereço, horários | Objeto `CONFIG`, no início do `<script type="module">` do `index.html` |
| Textos das seções | Direto no HTML |
| Cores | Variáveis em `:root` (`--stage`, `--ink`, `--polish`…) |
| Cores do esmalte nas amostras | Atributos `data-color` dos botões `.swatch` |
| Posição do frasco em cada seção | `POSES_D` (desktop) e `POSES_M` (mobile) no script |

Com `CONFIG.whatsapp` vazio, os botões de agendar levam ao bloco de contato. Preenchido, eles abrem o WhatsApp com uma mensagem que inclui só o serviço e a cor escolhidos, sem dados pessoais. Campos vazios aparecem na página como `[PENDENTE: …]`.

## Publicar

Publique só `index.html` e a pasta `assets/`. As pastas `tools/`, `fotos-originais/`, `fotos-tratadas/` e `node_modules/` são de trabalho.

Cabeçalhos recomendados na hospedagem (ajuste se mudar os CDNs):

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; connect-src 'self' https://cdn.jsdelivr.net; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; worker-src blob:; frame-ancestors 'none'
```

O `'unsafe-inline'` é necessário porque o prompt pede CSS e JS no próprio HTML. Para endurecer, troque por hashes dos blocos inline.

## Regenerar os assets

```powershell
npm run build:model
```

```powershell
npm run build:sprite
```

Para a imagem de reserva, com `npm run dev` rodando, abra <http://127.0.0.1:5173/tools/capture.html>. Ela grava `assets/fallback.webp` sozinha.

- `tools/build-model.mjs` gera o frasco por código: superfícies de revolução com seção em superelipse, rótulo desenhado com a Kaushan Script e materiais separados (`Glass` com transmissão, `Polish` com clearcoat, `Cap`, `Collar`, `Stem`, `Label`).
- `tools/build-sprite.mjs` recorta o fundo das fotos de `fotos-originais/` com um modelo que roda offline (`@imgly/background-removal-node`, licença AGPL, usado só como ferramenta local), enquadra e monta o sprite. Os recortes em qualidade cheia ficam em `fotos-tratadas/`.

## Escolhas e diferenças em relação ao prompt

- **Fotos reais no sprite.** A pedido, os quatro elementos são fotos da Unsplash (licença com uso comercial; autores no rodapé e em `licencas.json`), não ilustrações. O pincel tem esmalte rosa, mas sem gota pendurada. A "gota" é o esmalte escorrendo da boca de um frasco. A célula da mão mostra as duas mãos, porque a foto não permitia isolar uma só sem cortar os dedos.
- **Vidro.** O canvas é transparente sobre o HTML, e a transmissão física do three.js mostra um fundo branco no lugar da página. Por isso, na página, o vidro usa um material próprio: reflexos somados ao fundo real e bordas mais densas. O GLB continua com `KHR_materials_transmission` para outros visualizadores.
- **Faixa e onda** usam `--cream` (#FFF5F7), como diz a tabela de cores, e não #F4EFE4, que destoava do rosa.
- **Chips e seta vazada** têm um véu escuro translúcido (45%) atrás do branco. Branco puro sobre o rosa dava cerca de 2,1:1 de contraste; com o véu, cerca de 4,6:1 (calculado sobre a borda da vinheta).
- **Miniaturas:** a primeira mostra o frasco fechado. A segunda abre o frasco: a tampa sobe e revela o pincel com uma gota na ponta.
- **"Ver serviços"** leva à lista de serviços da seção 4 (`#servicos`), sincronizada com os chips do hero.
- **Seção 4 no mobile** cresce além de 100vh para caber o contato. Depois da última âncora, o frasco acompanha a página.
- **Indicador de carregamento:** uma gota rosa aparece enquanto o modelo carrega. Os shaders são compilados antes da abertura, para a queda não engasgar.
- **Qualidade adaptativa:** se a média do quadro passar de 24 ms, a densidade de pixels cai em passos até 1.

## Acessibilidade e movimento

HTML semântico (um `h1`, um `h2` por seção), foco visível com anel duplo, rótulos em todos os botões só de ícone e "Pular para o conteúdo". O controle de giro também funciona pelas setas do teclado.

Com `prefers-reduced-motion: reduce`, a página não usa Lenis, abertura, giro automático, desfoque, faixa animada nem flutuação. Os textos aparecem de imediato e o frasco só muda de pose com a rolagem.

## Checklist de testes (feito em 18/12/2026)

- [x] GLB carrega e aparece; vidro transparente, esmalte brilhante, rótulo legível
- [x] Queda de abertura, giro contínuo e mudança de pose nas 4 seções, nos dois sentidos da rolagem
- [x] Setas (¼ de volta), arraste com inércia, amostras de cor, chips e miniaturas
- [x] Sem rolagem horizontal em 1440 × 900, 768 × 1024 e 390 × 844
- [x] Sem erros no console; nenhum asset quebrado
- [x] Fluidez: ~10 ms por quadro, parado e rolando (1440 × 900, GPU integrada Radeon 760M)
- [x] Imagem de reserva quando o WebGL falha
- [ ] Movimento reduzido: implementado e revisado no código, mas não emulado no navegador de teste
- [ ] Safari e Firefox: não testados (o vidro usa recursos padrão do WebGL 2; vale conferir)

## Pendências do cliente

- Número de WhatsApp, perfil do Instagram, endereço e horários (`CONFIG`).
- Confirmar os serviços oferecidos (hoje: Manicure, Pedicure e Nail Art, como no briefing).
- Para um estabelecimento real: trocar as fotos de banco por fotos próprias autorizadas e não apresentar as atuais como trabalho do salão.
- Domínio definitivo, para `canonical`, `og:url`, `sitemap.xml` e `robots.txt`.
- Dados estruturados (`NailSalon`/`BeautySalon`) só depois que nome, endereço e horários forem confirmados.
- SEO não garante posição nem prazo de indexação.

## Seções adicionadas em 18/12/2026

- **`#beleza`, papel rasgado:** um papel impresso marfim e champanhe cobre o mosaico com as quatro fotos de unhas do cliente. Passar o mouse rasga o papel em volta do cursor; no celular, tocar abre um rasgo. Os rasgos fecham sozinhos em cerca de 2,5 s, e há uma abertura fixa no centro. Tudo roda em WebGL 2 puro, com um fragment shader próprio e sem bibliotecas. A seção só inicia quando chega perto da tela e para de desenhar quando sai. Densidade de pixels no máximo 1,5. Sem WebGL 2, mostra a foto estática. Respeita o movimento reduzido.
- **`#agendamento`, formulário:** pede nome, telefone (com máscara), serviço, data, horário de preferência, inspiração (as quatro fotos) e observações. Ao enviar, abre o WhatsApp **(38) 99987-3961** com a mensagem pronta para revisar. Nada é enviado a servidor nem guardado no site. Os botões "Agendar" levam a este formulário.
- **Botão flutuante do WhatsApp:** aparece depois do topo da página.
- **Rodapé:** virou um `<footer>` no fim da página.
- Para regenerar as imagens: `npm run build:reveal`.

## Otimizações de carregamento

- three.js minificado e `modulepreload` dos módulos, para baixar tudo em paralelo.
- A interface aparece logo; o frasco cai quando o modelo termina de carregar, em vez de a página esperar por ele.
- Lenis e a miniatura 3D só carregam quando o navegador fica ocioso.
- No celular, densidade de pixels máxima de 1,5.
- O canvas do frasco para de desenhar quando ele sai da tela.
- A seção nova carrega a imagem do tamanho da tela (107 KB no desktop, 85 KB no celular) só quando está perto.
- Cache de 30 dias para `/assets` na Vercel (`vercel.json`).

## Deploy

A Vercel publica o repositório GitHub como site estático. O `vercel.json` desliga instalação e build, e o `.vercelignore` deixa de fora as pastas de trabalho.
