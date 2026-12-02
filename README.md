# Controle de Performance Daytrade

Registro de operações, movimentações, saldos e metas por corretora. A planilha tem visualizações diária e mensal e exibe a conversão indicativa dos saldos em USD pela última cotação de venda do Banco Central (SGS 1). A cotação tem cache de uma hora no servidor. Em caso de indisponibilidade, a tela indica a última cotação disponível em cache ou informa a falha.

## Executar localmente

Use Node.js 22.18+ na linha 22 ou Node.js 24+.

```sh
git clone https://github.com/Narok94/Daytrade.git
cd Daytrade
npm ci
cp .env.example .env
```

Use uma branch isolada do Neon para preparar e validar o esquema. Configure `DATABASE_URL_UNPOOLED` com a conexão direta dessa branch. Preencha `DAYTRADE_BOOTSTRAP_USERNAME` e `DAYTRADE_BOOTSTRAP_PASSWORD` com o nome e a senha de pelo menos 12 caracteres do administrador inicial. Para vincular o histórico da conta local legada, defina `DAYTRADE_BOOTSTRAP_LEGACY_ID=1` durante a criação desse administrador.

```sh
npm run db:migrate
npm run db:bootstrap
```

Crie um papel de login exclusivo via SQL (`CREATE ROLE daytrade_app LOGIN NOBYPASSRLS`) e defina sua senha usando `\password daytrade_app` no psql. O papel deve ficar sem privilégios de proprietário ou associação a papéis administrativos do Neon. Execute as permissões abaixo como proprietário do esquema, substituindo `daytrade_app` pelo nome do papel. Use esse papel e o endpoint com pool do Neon em `DAYTRADE_DATABASE_URL`. O diário recusa conexões que contornem as políticas por usuário.

```sql
GRANT USAGE ON SCHEMA daytrade TO daytrade_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA daytrade TO daytrade_app;
GRANT SELECT, INSERT, UPDATE ON daytrade.users, daytrade.settings, daytrade.auth_limits, daytrade.journals TO daytrade_app;
GRANT SELECT, INSERT, DELETE ON daytrade.sessions TO daytrade_app;
GRANT SELECT, INSERT ON daytrade.legacy_backups TO daytrade_app;
```

Remova a senha de inicialização do ambiente após a criação. Use `GEMINI_API_KEY` no servidor para habilitar a análise. Revogue chaves distribuídas em builds antigas.

```sh
npm run dev
```

Abra `http://localhost:3000`. O Express serve a API e integra o Vite no desenvolvimento. Para testar a build com a mesma API, execute `npm run build` e `npm start`. `npm run preview` também inicia o Express. Use `PORT` e `HOST` para ajustar a escuta. Atrás de um proxy HTTPS fora da Vercel, defina `DAYTRADE_SECURE_COOKIES=true`.

## Dados e consumo

- O diário, as metas e a lixeira ficam no Neon, isolados pela conta autenticada. O primeiro acesso da conta vinculada, no perfil e na origem que guardam os dados antigos, importa o histórico automaticamente. O navegador mantém as chaves originais, e o banco guarda a cópia bruta em `daytrade.legacy_backups` na mesma transação da importação.
- Reimportações idênticas reutilizam o resultado existente. A mesclagem de origens diferentes preserva os registros do servidor e acrescenta identificadores novos. Se a importação falhar, a tela permite baixar os dados locais brutos e tentar novamente. Backups no banco podem ser exportados com o papel de manutenção autorizado, definindo `daytrade.user_id` na transação para o usuário em recuperação.
- A planilha usa os lançamentos do diário. O saldo inclui depósitos e saques na data selecionada e o resultado operacional usa apenas as operações. O lote registra a mesma entrada e payout em cada operação e respeita os limites diários da corretora.
- As senhas e os convites são protegidos com scrypt. Para habilitar o cadastro, defina um convite de pelo menos 16 caracteres no painel Admin. O logout, a pausa de conta e a redefinição de senha revogam as sessões correspondentes.
- A análise exige sessão e aceita JPEG de até 1 MB. Cada chamada ao Gemini, incluindo a contingência, conta nos limites de 5 por minuto por usuário e 50 por dia para o aplicativo. Um processo Express local pode usar o contador em memória. Em instalações distribuídas, configure `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`. A integração do Marketplace também pode fornecer `KV_REST_API_URL` e `KV_REST_API_TOKEN`.

O deploy automático da branch `main` está desabilitado na configuração da Vercel.

## Verificação

```sh
npm run typecheck
npm run build
npm audit --omit=dev
```

Com o servidor local aberto, `GET /api/health` responde com JSON. As rotas da API e a navegação da SPA também podem ser verificadas com a build servida pelo Express.

[Fonte da cotação USD/BRL](https://dadosabertos.bcb.gov.br/dataset/1-taxa-de-cambio---livre---dolar-americano-venda---diario)
