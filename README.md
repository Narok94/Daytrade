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

Preencha `DAYTRADE_ADMIN_PASSWORD` com uma senha de pelo menos 12 caracteres para a conta `admin`. Gere um valor aleatório para `DAYTRADE_SESSION_SECRET` com `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Adicione `GEMINI_API_KEY` para usar a análise de imagens. Se uma chave foi distribuída em uma build anterior, revogue-a e configure a nova no servidor.

```sh
npm run dev
```

Abra `http://localhost:3000`. O Express serve a API e integra o Vite no desenvolvimento. Para testar a build com a mesma API, execute `npm run build` e `npm start`. `npm run preview` também inicia o Express. Use `PORT` e `HOST` para ajustar a escuta. Atrás de um proxy HTTPS fora da Vercel, defina `DAYTRADE_SECURE_COOKIES=true`.

## Dados e consumo

- O diário permanece no armazenamento do navegador, separado por conta e origem. Para acessar o histórico existente, use a mesma origem e o mesmo perfil do navegador. A conta `admin` mantém o identificador antigo. O histórico legado e a lixeira são lidos automaticamente. Restaurar mescla os registros pelo identificador e recalcula os saldos.
- A planilha usa os lançamentos do diário. O saldo inclui depósitos e saques na data selecionada e o resultado operacional usa apenas as operações. O lote registra a mesma entrada e payout em cada operação e respeita os limites diários da corretora.
- A API exige sessão em cookie e recebe imagens JPEG de até 1 MB. Cada chamada ao Gemini, inclusive a tentativa de contingência, conta nos limites de 5 por minuto e 50 por dia. A autenticação limita tentativas a 30 por 15 minutos. Um único processo Express pode usar o contador em memória. Na Vercel e em instalações distribuídas, configure `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` para compartilhar os contadores.

O deploy automático da branch `main` está desabilitado na configuração da Vercel.

## Verificação

```sh
npm run typecheck
npm run build
npm audit --omit=dev
```

Com o servidor local aberto, `GET /api/health` responde com JSON. As rotas da API e a navegação da SPA também podem ser verificadas com a build servida pelo Express.

[Fonte da cotação USD/BRL](https://dadosabertos.bcb.gov.br/dataset/1-taxa-de-cambio---livre---dolar-americano-venda---diario)
