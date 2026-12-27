# Arquitetura

O frontend estático no Sites chama a API Cloudflare Worker por HTTPS. O Worker encaminha cada sessão ao Durable Object do espaço de trabalho. O SQLite do objeto mantém usuários, fluxos, versões, execuções, etapas, filas e auditoria. Um objeto de diretório associa e-mails cadastrados aos espaços. O D1 contém o esquema e o conjunto de referência.

```mermaid
flowchart TD
  U[Interface React] --> W[Worker API]
  W --> D[Diretório]
  W --> T[Espaço de trabalho]
  T --> S[SQLite]
  T --> Q[Fila persistente]
  Q --> A[Alarme e execução]
  A --> S
  W --> B[D1 referência]
```

O motor persiste o cursor e os resultados por etapa. A chave de deduplicação é única por espaço. Os alarmes processam tarefas pendentes e agendamentos. Falhas têm tentativas limitadas com espera progressiva. Os conectores internos gravam registros por identificador externo.

## Limitações

O processamento é sequencial por execução. As condições e filtros encerram a sequência quando a expressão não corresponde. Repetição e agregação operam sobre listas limitadas. As fotografias são ilustrativas. Dados de histórico inicial são simulados. Não há integração comercial ou cobrança real.
