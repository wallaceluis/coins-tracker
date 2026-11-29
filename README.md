# Market Tracker

[![CI](https://github.com/wallaceluis/coins-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/wallaceluis/coins-tracker/actions/workflows/ci.yml)
[![Price alerts](https://github.com/wallaceluis/coins-tracker/actions/workflows/alerts-cron.yml/badge.svg)](https://github.com/wallaceluis/coins-tracker/actions/workflows/alerts-cron.yml)

Painel de **criptomoedas e ações da B3** com gráficos, conversor e **alertas de preço por e-mail**. Qualquer pessoa pode criar um alerta sem cadastro: basta informar o e-mail e o preço-alvo, confirmar pelo link recebido e pronto.

**Demo:** https://coins-tracker-taupe.vercel.app

![Aba Bolsa no tema escuro](docs/screenshot-dark.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshot-alert.png" alt="Criando um alerta" /></td>
    <td width="50%"><img src="docs/email-alert.png" alt="E-mail de alerta" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-light.png" alt="Tema claro" /></td>
    <td><img src="docs/screenshot-manage.png" alt="Página Meus alertas" /></td>
  </tr>
</table>

## Funcionalidades

- **Duas abas**:
  - **Cripto**: top 20 da CoinGecko, gráfico de 7 dias, 1 mês, 3 meses ou 1 ano, cotação em BRL, USD, EUR, GBP ou JPY.
  - **Bolsa**: principais ações da B3 pela brapi.dev, mais as que a pessoa adicionar pela busca (salvas no navegador), com gráfico de 7 dias, 1 mês ou 3 meses, máximas e mínimas do dia e de 52 semanas.
- **Minha carteira** (`/carteira`): registre compras e vendas de ações e criptos e veja o patrimônio, o preço médio, o lucro não realizado e o realizado e o peso de cada ativo, tudo em reais. Fica salva só no navegador, com exportação e importação em JSON.
- **Alertas por e-mail** ("avise quando PETR4 cair para R$ 36"):
  - Sem cadastro, com confirmação por e-mail (double opt-in): ninguém consegue inscrever o e-mail de outra pessoa.
  - Dispara uma vez ao cruzar o alvo e só rearma quando o preço volta com folga de 0,5%, então não chega um e-mail a cada oscilação.
  - Página "Meus alertas" e link de remoção em todo e-mail, com descadastro de um clique (`List-Unsubscribe`) no Gmail e no Outlook.
  - Limites contra abuso: 10 alertas ativos por e-mail, 5 pedidos pendentes por hora e um campo honeypot.
- **Alertas no Telegram** (opcional): em "Meus alertas", o botão *Conectar Telegram* abre o bot com um link de uso único (vale 30 min). A partir daí cada alerta também chega como mensagem, com os comandos `/alertas` e `/parar`. Se a pessoa bloquear o bot, o chat é desconectado sozinho e o e-mail continua funcionando.
- **Conversor nos dois sentidos**: quanto de cripto ou quantas ações o seu dinheiro compra, e o contrário.
- **Atualização automática**: a cada 60 s para cripto e 5 min para ações, pausada com a aba em segundo plano.
- **Interface**: 3 idiomas, tema claro/escuro que segue o sistema, acessível por teclado e responsiva.

## Arquitetura

```mermaid
flowchart LR
  subgraph Vercel
    FE[Vue 3 SPA] -->|/api/quotes| Q[quotes.ts]
    FE -->|/api/alerts| A[alerts/*.ts]
    C[cron/check-alerts.ts]
  end
  M --> CG[(CoinGecko)]
  Q --> Cache[(Postgres<br/>quote_cache)] --> BR[(brapi.dev)]
  A --> DB[(Postgres<br/>alerts)]
  A --> RS[Resend]
  GH[GitHub Actions<br/>a cada 15 min] -->|Bearer CRON_SECRET| C
  C --> DB & CG & Cache
  C --> RS
```

- **Front**: Vue 3 (Composition API), TypeScript, Tailwind CSS 4, VueUse e gráficos em SVG próprio.
- **API**: funções serverless da Vercel na pasta `api/` (Web `Request`/`Response`). O token da brapi e a chave da CoinGecko nunca vão para o navegador.
- **Banco**: Postgres via [`postgres`](https://github.com/porsager/postgres). O esquema é criado sozinho no primeiro acesso (`server/schema.ts`).
- **Cache de cotações da B3**: 15 min durante o pregão e 6 h fora dele, no Postgres e na CDN da Vercel, para caber no plano grátis da brapi.
- **Cron**: o GitHub Actions chama `/api/cron/check-alerts` a cada 15 min. Ações só são verificadas no horário do pregão.

```
api/                 rotas serverless (quotes, alerts, alerts/confirm|manage|unsubscribe, cron)
server/              lógica do backend: banco, cotações, regras dos alertas, e-mails
shared/              tipos usados pelo front e pelo back
src/                 app Vue (views, components, composables)
```

## Finanças (área logada e compartilhável)

Em `/financas`, cada pessoa entra com e-mail e senha (Supabase Auth) e organiza o dinheiro em **espaços**. Um espaço pode ser só seu ou dividido com quem você convidar por link (casal, família, república, viagem).

- **Lançamentos**: receitas e despesas por categoria e conta, com quem pagou e a opção "dividir entre todos".
- **Orçamento**: limite mensal por categoria, com aviso a partir de 80% e acima de 100%.
- **Investimentos**: ações da B3 e cripto cotadas pelas mesmas APIs do painel, mais renda fixa com valor manual. Mostra o resultado e a distribuição da carteira.
- **Divisão**: saldo de cada pessoa nas despesas divididas e o menor número de pagamentos para acertar.
- **Gastos pelas notificações**: o celular (MacroDroid ou Tasker no Android, Atalhos no iPhone) manda o texto da notificação do banco para `POST /api/finance/notify`. O app lê o valor e o estabelecimento (`shared/notification.ts`) e cria um lançamento pendente para revisão, já com a categoria usada da última vez na mesma loja.
- Tudo em tempo real entre os membros (Supabase Realtime). O acesso é protegido por RLS: só membros do espaço leem e escrevem os dados dele.

**Configuração**

1. Crie um projeto no Supabase e rode `supabase/migrations/20261128000000_finance.sql` (SQL Editor ou `supabase db push`).
2. Em *Authentication → Sign In / Providers → Email*, desligue **Confirm email** ou configure um SMTP próprio em *Authentication → Emails* (o Resend serve). O SMTP padrão do Supabase só entrega para membros da organização.
3. Em *Authentication → URL Configuration*, coloque a URL do app em **Site URL** e em **Redirect URLs** (para os links de confirmação e de nova senha).
4. Na Vercel, defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (a chave publicável pode ir para o navegador). A função `/api/finance/notify` usa as mesmas variáveis.

**App Android (APK) que lê as notificações sozinho**

Um site (nem o PWA instalado) não consegue ler as notificações de outros apps, nem no Android nem no iPhone. Para isso existe o app nativo em `android/` (Kotlin, sem bibliotecas extras), instalado fora da Play Store, sem conta de desenvolvedor:

- Abre o próprio app de Finanças (o PWA) e tem um leitor de notificações (`NotificationListenerService`).
- Só envia notificações dos apps escolhidos (bancos, cartões, Mensagens para SMS) e que falam de valor em R$. Elas vão para a Edge Function `notify`, que lê o valor e o estabelecimento e cria o lançamento para revisar. Sem internet, guarda e reenvia depois.
- O GitHub Actions (`.github/workflows/android.yml`) compila, roda os testes e publica o APK na release `android-latest`.

Instalar no celular:

1. No Android, baixe `financas.apk` em <https://github.com/wallaceluis/coins-tracker/releases/download/android-latest/financas.apk> (ou pelo link em Ajustes dentro do app web).
2. Abra o arquivo e permita "instalar apps desconhecidos" para o navegador quando o Android pedir.
3. Abra o Finanças, entre na sua conta e vá em **Ajustes → Gastos pelas notificações → Ativar neste celular**. O token vai sozinho para o app e abre a tela de captura.
4. Toque em **Permitir acesso**, ligue o Finanças na lista de acesso às notificações e confira os bancos marcados. Use **Enviar notificação de teste** para conferir.
5. Em Xiaomi, Samsung e Motorola, deixe o Finanças como "Sem restrições" em Bateria para o sistema não fechar o leitor.

Assinatura: para as atualizações instalarem por cima, todos os APKs precisam da mesma chave. Ela fica nos secrets do repositório `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`. Sem eles, o APK sai com a chave de debug do runner.

**Publicação sem Vercel (servidor próprio)**

- Captura de notificações: Edge Function do Supabase `notify` (`supabase/functions/notify`), em `https://<projeto>.supabase.co/functions/v1/notify`. Publicada com `verify_jwt = false`, porque quem autentica é o token `fin_...` de cada celular.
- Site: `deploy/oracle/deploy.sh` gera o build e publica num servidor com Dokploy + Traefik, como um serviço `nginx:alpine` de 32 MB, com HTTPS automático (Let's Encrypt). Uso: `SSH_KEY=caminho/da/chave deploy/oracle/deploy.sh`. Para um domínio próprio, aponte o DNS para o servidor e rode com `HOST=financas.seudominio.com.br`.
- Nessa hospedagem não há as funções `/api` da Vercel: as cotações da carteira e o painel de mercado só funcionam onde elas rodam.

## Configuração (tudo no plano grátis)

1. **Banco**: no projeto da Vercel, vá em *Storage → Create Database → Neon (Postgres)* e conecte ao projeto. A Vercel cria a variável `DATABASE_URL` sozinha. Supabase também funciona; nesse caso use a URL do *connection pooler*.
2. **brapi**: crie uma conta em [brapi.dev](https://brapi.dev) e copie o token.
3. **Resend**: com o domínio já verificado, crie uma API key em *API Keys*.
4. **Variáveis na Vercel** (*Settings → Environment Variables*):

   | Variável         | Valor                                                     |
   | ---------------- | --------------------------------------------------------- |
   | `DATABASE_URL`   | criada pela integração do Neon                            |
   | `BRAPI_TOKEN`    | token da brapi                                            |
   | `COINGECKO_API_KEY` | opcional: chave Demo grátis da CoinGecko (mais limite) |
   | `RESEND_API_KEY` | chave do Resend                                           |
   | `ALERTS_FROM`    | `Market Tracker <alertas@wallaceluis.com.br>`             |
   | `APP_URL`        | `https://coins-tracker-taupe.vercel.app`                  |
   | `CRON_SECRET`    | um texto aleatório longo (ex.: `openssl rand -hex 32`)    |

   | `TELEGRAM_BOT_TOKEN` | opcional: token do bot criado no [@BotFather](https://t.me/BotFather) |
   | `TELEGRAM_BOT_USERNAME` | opcional: @username do bot                             |
   | `TELEGRAM_WEBHOOK_SECRET` | opcional: texto aleatório (`openssl rand -hex 32`)   |

5. **Secrets no GitHub** (*Settings → Secrets and variables → Actions*): `APP_URL` e `CRON_SECRET` com os mesmos valores.
6. Faça um novo deploy na Vercel e rode o workflow **Price alerts** manualmente uma vez (*Actions → Price alerts → Run workflow*) para conferir.
7. **Telegram** (opcional): com as três variáveis `TELEGRAM_*` configuradas e o deploy feito, registre o webhook e o menu de comandos do bot uma vez:

   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/telegram/setup"
   ```

> O GitHub pausa workflows agendados em repositórios públicos sem nenhum commit há 60 dias; se isso acontecer, é só reativar em *Actions*. Para não depender disso, dá para apontar um serviço gratuito como o [cron-job.org](https://cron-job.org) para a mesma URL com o cabeçalho `Authorization`.

## Como rodar localmente

```bash
npm install
npm run dev          # só o front (a aba Bolsa e os alertas precisam da API)
npx vercel dev       # front + funções /api, lendo as variáveis de .env.local
```

Copie `.env.example` para `.env.local` e preencha o que for usar.

### Testes

| Comando              | O que faz                                                         |
| -------------------- | ----------------------------------------------------------------- |
| `npm test`           | Testes do front e do back (Vitest)                                |
| `npm run lint`       | ESLint                                                            |
| `npm run type-check` | vue-tsc no front e tsc no backend                                 |

Os testes de integração dos alertas rodam contra um **Postgres real**, com CoinGecko, brapi e Resend simulados. Eles cobrem criação, confirmação por link, disparo único, rearme, horário do pregão, cache de cotações, remoção, limites e autenticação do cron. Ficam desligados sem `TEST_DATABASE_URL`; o CI sobe um Postgres para eles:

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:5432/market_test npm test
```

---

## English

Crypto **and Brazilian stock (B3)** dashboard with charts, a converter and **email price alerts**. Anyone can create an alert without signing up: enter an email and a target price, then confirm through the link (double opt-in). Alerts fire once when the target is crossed and re-arm with a 0.5% margin; every email has a one-click unsubscribe.

Vue 3 + TypeScript + Tailwind CSS on Vercel, with serverless functions for the brapi proxy, alert API and cron; Postgres (Neon/Supabase) for alerts and quote caching; Resend for email; GitHub Actions triggers the check every 15 minutes. Integration tests run against a real Postgres in CI.
