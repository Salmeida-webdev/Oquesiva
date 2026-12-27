# Oquesiva

Plataforma web de integração e automação visual. A interface React/Vite é publicada na Netlify e a API roda em Cloudflare Workers. Cada espaço de trabalho utiliza seu próprio SQLite em Durable Objects. O banco D1 `oquesiva-production` mantém o esquema e a base de referência.

## Recursos

Fluxos versionados, execução com fila e tentativas, aprovações, registros, importação e reversão, webhooks assinados, agendamentos, OAuth de leitura, equipe, políticas de acesso, sessões e TOTP. Os conectores de mensagens e os planos são demonstrativos e não enviam mensagens nem realizam cobranças reais.

## Desenvolvimento

Requer Node.js 24.

```bash
npm ci
node server/local.js
# Em outro terminal
npm run dev
npm test
npm run build
```

A interface local abre em http://127.0.0.1:5173. Para testar o Worker e o SQLite dos Durable Objects, configure `AUTH_KEY` em `.dev.vars`, execute `npm run worker` e rode `TEST_API_URL=http://127.0.0.1:8787 node tests/worker.integration.mjs`.

## Publicação

O arquivo `netlify.toml` configura a interface, a URL pública da API e o diretório de publicação. O build gera CSP com hash SHA-384 e integridade do script de entrada. As políticas bloqueiam scripts injetados sem autorização. O projeto usa estilos inline para gráficos e componentes, por isso mantém `style-src 'unsafe-inline'`.

`wrangler.toml` define o Worker, D1 e Durable Objects. Configure `AUTH_KEY` como secret no Worker, com pelo menos 32 caracteres. Nunca inclua esse segredo no repositório. Para preparar o bundle, execute `npm run build:worker`.

## Isolamento e acesso

O diretório de contas roteia o login ao espaço correspondente. Tokens de sessão são aleatórios, armazenados como hash e revogáveis. Permissões e identificadores de espaço são verificados no servidor. Os perfis públicos preenchem credenciais demonstrativas e criam um espaço independente a cada acesso. Cadastros de membros no espaço demonstrativo usam o domínio reservado `example.test`.

Dados de produção exigem política de retenção, verificação de e-mail e integrações externas específicas. O projeto não fornece serviços reais de cobrança ou envio de mensagens.

Desenvolvido por LMX Soluções Digitais/Segundo Almeida.
