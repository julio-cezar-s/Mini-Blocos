# Mini-Blocos — guia técnico do projeto

Este README é o mapa de referência para manutenção e evolução do Mini-Blocos. Antes de alterar qualquer parte do jogo, consulte a seção correspondente, leia o código atual e os testes relacionados. **O código e os testes são a fonte da verdade; este documento orienta a navegação, mas não substitui a verificação.**

## 1. Visão geral

- Jogo de sobrevivência e construção em blocos 3D, executado no navegador.
- JavaScript clássico (scripts globais, sem sistema de módulos ES), HTML e CSS.
- Renderização com **Three.js r128**.
- Mundo e progresso salvos no `localStorage` do navegador.
- Modo Solo e modo Online com Supabase Realtime.
- Publicação pelo GitHub Actions no GitHub Pages.

**Site:** https://julio-cezar-s.github.io/Mini-Blocos/  
**Repositório:** https://github.com/julio-cezar-s/Mini-Blocos  
**Branch de trabalho:** `main`

## 2. Como o projeto é executado

Há dois caminhos de carregamento:

1. **Desenvolvimento pelo `index.html`:** o carregador lê as listas `CSS` e `JS`, baixa os arquivos sequencialmente e executa os scripts na ordem declarada. A IA dos nômades é uma exceção controlada: o carregador lê `js/entities/nomad-ai/parts.json`, reúne os fragmentos na ordem do manifesto e executa o conjunto como um único script.
2. **Publicação:** `build.mjs` lê as mesmas listas do `index.html`, concatena CSS e JavaScript em arquivos versionados dentro de `dist/`, valida a sintaxe e gera `dist/version.json`. Para a IA dos nômades, usa o mesmo `parts.json`.

**Regra crítica:** a ordem das listas dentro de `index.html` é dependência de execução. Não reorganize scripts por conveniência. Um arquivo novo deve ser incluído no ponto correto da lista, depois de suas dependências. O build falha se encontrar arquivos JS/CSS que não estejam registrados (exceto Web Workers identificados no código).

### Arquivos centrais

| Caminho | Responsabilidade |
|---|---|
| `index.html` | Estrutura da página, carregador, listas ordenadas de CSS/JS e diagnóstico inicial |
| `build.mjs` | Montagem de produção, validação de sintaxe e geração de `dist/` |
| `package.json` | Comandos de build e testes |
| `js/main.js` | Inicialização final do jogo |
| `js/core/loop.js` | Loop principal e atualização dos sistemas |
| `js/world/constants.js` | Dimensões, arrays e constantes fundamentais do mundo |
| `js/world/blocks.js` | Definições dos blocos |
| `js/world/terrain.js` | Geração do terreno |
| `js/storage/load-world.js` | Leitura e validação inicial do save |
| `js/storage/save-world.js` | Persistência do mundo e estado dos sistemas |
| `js/world/village.js` | Geração da aldeia e definição de `VILLAGE` |
| `js/net/` | Configuração, sincronização e recuperação do modo Online |

## 3. Mapa das pastas

| Pasta | Conteúdo |
|---|---|
| `css/base`, `hud`, `overlays`, `ui`, `panels`, `mobile` | Estilos separados por área da interface |
| `js/world` | Mundo, blocos, terreno, água e origem do terreno |
| `js/storage` | Carregamento, validação e salvamento |
| `js/render` | Cena, texturas, chunks, atmosfera, céu e efeitos |
| `js/player` | Jogador, colisão, ferramentas, interação e morte |
| `js/inventory` | Itens e quantidades |
| `js/input` | Teclado, mouse e controles de toque |
| `js/ui` | HUD, inventário, mapa, ícones e atualização |
| `js/systems` | Sobrevivência e sistemas gerais |
| `js/combat` | Combate corpo a corpo e arco |
| `js/blocks` | Comportamento de blocos funcionais |
| `js/entities` | Animais, predadores, nômades, peixes e montarias |
| `js/net` | Multijogador e transferência/recuperação de estado |
| `js/core` | Loop principal |
| `tests` | Testes automatizados e auxiliares de teste |
| `scripts` | Verificações e tarefas auxiliares de publicação |

## 4. IA dos nômades — estrutura modular

O arquivo antigo da IA foi dividido para facilitar manutenção. **Não volte a concentrar toda a lógica em `js/entities/nomad-ai.js`.** Esse arquivo é apenas o ponto de entrada. A ordem oficial está em `js/entities/nomad-ai/parts.json`.

| Módulo | Responsabilidade |
|---|---|
| `01-config-movement.js` | Configurações, regras, utilidades e movimentação básica |
| `02-pathfinding-targets.js` | Busca de caminhos, rotas e alvos |
| `03-resource-jobs.js` | Trabalhos, coleta, transporte e recursos |
| `04-ranch-terrain.js` | Estado do curral, seleção do local e preparação/nivelamento do terreno |
| `05-ranch-fence-lamps.js` | Cerca, portão e instalação dos dois lampiões |
| `06-ranch-animals.js` | Pastor, corda, condução, animais e alimentação |
| `07-builder.js` | Planejamento e construção de casas e galpões |
| `08-nomad-behavior.js` | Estados, decisões, tarefas e comportamento |
| `09-rules-book-integration.js` | Livro de regras e integração com a interface |

Ao criar, renomear ou reordenar um fragmento, atualize o manifesto `parts.json`. Os testes usam `tests/helpers/nomad-ai-source.mjs`, que concatena os fragmentos na ordem oficial. O `index.html` e o `build.mjs` também dependem desse manifesto.

**Limite organizacional:** manter os arquivos de código pequenos, preferencialmente abaixo de aproximadamente 200 linhas por arquivo, sem cortar funções no meio. Se um módulo crescer demais, planejar uma divisão por responsabilidade e adaptar carregador, build e testes juntos.

### Regras importantes do curral

- O pastor só tenta construir quando está no modo Solo, a regra de cuidado do curral está habilitada e ele pode editar o mundo.
- A escolha do local depende de terreno natural, área livre, distância de construções e acesso ao baú.
- O planejamento analisa a área completa do curral e sua saída. O terreno precisa ficar nivelado antes da cerca.
- O aterro só pode usar blocos inteiros, sólidos e com colisão completa. Não usar escadas, rampas, lajes, folhas, cercas ou blocos funcionais como preenchimento.
- A operação de nivelamento deve ser transacional: se a aplicação, a atualização visual ou o salvamento falhar, restaurar terreno e estoque.
- A cerca e o portão são validados antes da construção; os dois lampiões são instalados em postes, sem alterar a iluminação global.
- Proteger construções, plantações, estradas e áreas modificadas pelo jogador. Não apagar nem sobrescrever saves para facilitar testes.

Arquivos associados à proteção do terreno:
- `js/world/terrain-origin.js`: captura e verifica a referência do terreno natural.
- `js/world/terrain-origin-village.js`: limita a referência à região da aldeia.
- `js/storage/load-world.js`: restaura a referência salva ou desativa a proteção quando não há referência válida.
- `tests/ranch-terrain-plan.test.mjs`, `tests/ranch-fence-atomic.test.mjs`, `tests/ranch-lamp-posts.test.mjs` e `tests/ranch-pen-restore.test.mjs`: testes do curral.

**Investigação em andamento:** houve uma validação em que os nômades apareceram e trabalharam normalmente, mas o pastor ainda não iniciou a preparação do curral. A regra foi confirmada como ligada, havia baú funcional com blocos adequados e o teste era em modo Solo. A causa raiz ainda não foi confirmada. Não registrar como resolvido nem alterar o sistema por tentativa; retomar a investigação pelo fluxo `idle → pastorPick() → findSite() → siteOK() → planPenTerrain()` e coletar evidência do ponto em que o fluxo para.

## 5. Salvamento e proteção dos dados

- Save principal: chave `miniblocos_v1` no `localStorage`.
- Backup automático de save inválido/incompatível: `miniblocos_v1_backup`.
- Dados do curral usam uma chave própria derivada da seed do mundo.
- O carregamento valida dimensões, versão e IDs de blocos antes de aceitar um save.
- O estado de origem natural do terreno é serializado junto ao estado salvo quando disponível.
- O modo Online usa um caminho diferente de persistência/sincronização; não presumir que funções do modo Solo podem editar o mundo online.

**Nunca limpar, substituir ou migrar saves reais sem autorização e sem plano de recuperação.** Para testes destrutivos, usar um mundo temporário e confirmar o que será descartado antes de qualquer ação.

## 6. Testes e build

Requisito local: **Node.js 20** (o GitHub Actions usa Node 20).

Comandos:

```bash
npm test
```

Executa todos os testes `tests/*.test.mjs` e, em seguida, `build.mjs`.

```bash
npm run build
```

Gera a publicação em `dist/`. Essa pasta é artefato de build; a fonte editável continua nas pastas `js/`, `css/`, `index.html` e nos arquivos de configuração.

Os testes usam o runner nativo `node:test`. Para a IA dos nômades, os testes devem carregar os módulos via `tests/helpers/nomad-ai-source.mjs`, não ler o ponto de entrada vazio como se contivesse toda a lógica.

### GitHub Actions

- `.github/workflows/ci.yml`: executa `npm test` em pushes para `main` e pull requests.
- `.github/workflows/pages-deploy.yml`: testa, gera `dist/`, publica no GitHub Pages e executa a verificação pós-publicação em `scripts/smoke-test-published-site.mjs`.

Uma alteração só deve ser considerada publicada depois de conferir a execução correspondente do workflow de publicação. Testes locais/CI aprovados não substituem a validação do comportamento no navegador e no aparelho.

## 7. Procedimento obrigatório para mudanças

Seguir esta sequência, uma etapa de cada vez:

1. **Entender o problema:** reproduzir ou delimitar o comportamento e coletar a primeira evidência útil.
2. **Investigar a causa raiz:** ler o fluxo completo envolvido, dependências, histórico recente e testes existentes. Não assumir a causa pelo sintoma.
3. **Planejar:** identificar os arquivos que realmente precisam mudar, os riscos e os testes de regressão.
4. **Alterar o mínimo necessário:** preservar APIs, saves, ordem de carregamento, regras do jogo e funcionalidades já aprovadas.
5. **Testar:** criar/ajustar teste que reproduza o defeito, executar a suíte e o build.
6. **Revisar o diff:** conferir se não houve alteração incidental, arquivo vazio, duplicação ou mudança fora do escopo.
7. **Publicar e verificar:** conferir CI, deploy e, quando relevante, testar no navegador e no Galaxy A37.

Não fazer várias mudanças independentes de uma vez. Se um teste falhar, parar e entender a falha antes de continuar. Não afirmar que algo funciona apenas porque o código parece correto.

## 8. Diretrizes de qualidade e segurança

- Manter a arquitetura atual de JavaScript clássico; não migrar para React ou outro framework sem necessidade demonstrada e decisão explícita.
- Preservar a ordem de carregamento dos scripts e estilos.
- Evitar arquivos grandes: dividir por responsabilidade, com comentários curtos explicando o propósito dos blocos.
- Não criar arquivos ou pastas vazios.
- Não remover funcionalidades, saves, estruturas ou conteúdo existente para simplificar uma correção.
- Não introduzir dependências pagas ou serviços novos sem necessidade e autorização.
- Não colocar segredos, tokens privados ou chaves `service_role` no repositório. A chave Supabase publishable pode ser usada no cliente; credenciais secretas nunca.
- Em mudanças no multiplayer, avaliar autenticação, integridade dos remetentes, sincronização, recuperação e concorrência. Não declarar recuperação ou failover seguros sem testes específicos.
- Para desempenho, medir antes e depois no mesmo cenário e aparelho. Não prometer ganho de FPS sem medição.

## 9. Ferramentas de apoio

Quando disponíveis e pertinentes:
- **Superpowers:** brainstorming, investigação sistemática, planejamento, TDD, revisão e verificação.
- **GitHub:** inspecionar arquivos, commits, Actions e publicar alterações.
- **Context7:** consultar documentação atualizada de bibliotecas/APIs.
- **GitHub Actions Pin Check:** verificar referências de Actions e planejar fixação por SHA após confirmar versões oficiais.
- **PostHog:** analisar eventos e comportamento, somente se a integração estiver configurada.
- **Sentry/SonarQube:** usar quando houver conexão/ferramenta disponível; não afirmar que uma análise foi executada sem evidência.
- **Linear:** organizar tarefas quando o projeto estiver configurado.

## 10. Acompanhamento da segurança do multiplayer

Esta seção registra o andamento técnico das correções de segurança já identificadas no Mini-Blocos. **Ela não representa aprovação global nem substitui a auditoria completa pelo Protocolo Mestre vigente.** A versão atual do protocolo central ainda precisa ser confirmada antes de declarar todas as etapas normativas concluídas.

### Correções implementadas

| Controle / achado | Situação | Registro |
|---|---|---|
| Recuperação de liderança: impedir que um jogador com mundo desatualizado volte a enviar mensagens de gameplay sem ressincronizar | **Concluído no código** — sincronização individual por peer/epoch, ticket vinculado ao host e bloqueio de gameplay até confirmação de resync | Implementação e regressões registradas no histórico do projeto |
| Aleatoriedade de IDs e códigos de sala | **Concluído no código** — geração com `crypto.getRandomValues`, rejeição para evitar viés de módulo e código de sala ampliado para 8 caracteres | `js/net/multiplayer.js` e `js/net/snapshot-preview.js` |
| RLS em `private.world_peer_bindings` | **Concluído** — RLS ativado por migração; acesso direto de clientes continua restrito | `supabase/migrations/20261224015334_enable_rls_world_peer_bindings.sql` |
| Acesso aos canais Realtime | **Concluído no código/configuração** — canais privados e policies que verificam vínculo de membro online com a sala | `supabase/migrations/20261224015400_require_world_members_for_realtime.sql`, `supabase/migrations/20261224015600_move_realtime_guard_private.sql` e `js/net/multiplayer.js` |
| Tentativas excessivas de criação e entrada em salas | **Concluído no backend** — limites por usuário e por IP (hash SHA-256), resposta HTTP 429 ao exceder e validação IPv4 corrigida nas duas Edge Functions | `supabase/migrations/20261224015500_limit_world_room_attempts.sql`, `supabase/migrations/20261224015700_limit_world_room_attempts_by_ip.sql`, Edge Functions `create-world-session` e `join-world-session` |

### Pendências e limitações conhecidas

| Controle / achado | Situação | Próxima ação |
|---|---|---|
| Proteção do Supabase contra senhas comprometidas (`auth_leaked_password_protection`) | **Pendente** | Verificar/configurar no Supabase quando houver ferramenta de administração compatível. O fluxo atual usa autenticação anônima; isso não elimina a importância do controle para eventual autenticação por senha. |
| Proteção contra abuso distribuído, troca de IP e criação repetida de identidades | **Em preparação** — widget Turnstile criado na conta Cloudflare para `julio-cezar-s.github.io`; ainda não ativado no Supabase nem integrado ao cliente | Configurar o Secret Key diretamente em Supabase Auth > Bot and Abuse Protection, habilitar Cloudflare Turnstile e então integrar a Sitekey ao fluxo `signInAnonymously({ options: { captchaToken } })`. Não armazenar o segredo no repositório. Até concluir essa etapa, VPNs, proxies e botnets continuam sendo uma limitação. |
| Auditoria integral de todos os controles do Protocolo Mestre vigente | **Não verificada nesta atualização** | Consultar o registro oficial de versões, ler o documento vigente e mapear cada controle à arquitetura e às evidências do projeto. |

### Achados do Security Advisor avaliados

- O aviso `auth_allow_anonymous_sign_ins` em `realtime.messages` foi investigado. As policies estão restritas ao papel SQL `authenticated` e chamam `private.can_access_world_realtime_topic()`, que exige sessão ativa/recuperando, usuário autenticado correspondente a membro online, sem saída registrada e presença recente (45 segundos). A permissão da policy não concede acesso ao papel SQL `anon`; a identidade criada por `signInAnonymously()` recebe papel `authenticated`. O aviso é, portanto, uma classificação genérica da autenticação anônima, não evidência isolada de acesso irrestrito. Não remover a policy, pois isso quebraria o multiplayer.
- O aviso `rls_enabled_no_policy` nas tabelas do schema `private` também foi avaliado. As dez tabelas listadas não concedem SELECT aos papéis `anon` ou `authenticated`; o acesso é restrito ao proprietário e, nas tabelas operacionais, a `service_role`. Ausência de policy é intencional nesse modelo de acesso fechado. Não criar policies permissivas apenas para eliminar o aviso.
- Essas verificações foram feitas por consulta ao catálogo de policies, definição da função de autorização e privilégios efetivos. Não substituem testes de penetração ou testes funcionais entre clientes.

### Validação e limites das evidências

- As correções acima foram registradas como implementadas nas etapas anteriores da manutenção. Isso não significa que todos os testes de integração, testes entre aparelhos ou verificações de produção tenham sido executados após cada mudança.
- Por solicitação do proprietário, a rodada atual está priorizando correções; testes adicionais ficam para uma etapa posterior. Não marcar testes pendentes como aprovados.
- A policy Realtime permite a identidade autenticada anônima do Supabase somente quando a função de autorização confirma que ela pertence à sala e atende às condições de presença. Isso não equivale a liberar acesso irrestrito ao papel SQL `anon`.
- Os limites agora são aplicados por usuário e por IP. O IP é obtido de `cf-connecting-ip` (sem fallback para `x-forwarded-for`) e armazenado somente como hash SHA-256. Se o cabeçalho estiver ausente ou inválido, a função falha fechada com HTTP 503. Isso depende do encaminhamento do cabeçalho pela infraestrutura Supabase/Cloudflare e não bloqueia abuso distribuído, VPNs ou proxies.
- Não publicar segredos, tokens, chaves privadas ou credenciais neste documento.

**Regra de continuidade:** corrigir e registrar uma falha por vez. Se uma correção apresentar erro, investigar e resolver a causa antes de avançar. Atualizar esta tabela somente com evidência observável; separar sempre implementação, teste e publicação.

## 11. Links rápidos

- [Código-fonte](https://github.com/julio-cezar-s/Mini-Blocos)
- [IA modular dos nômades](https://github.com/julio-cezar-s/Mini-Blocos/tree/main/js/entities/nomad-ai)
- [Testes](https://github.com/julio-cezar-s/Mini-Blocos/tree/main/tests)
- [Workflows do GitHub Actions](https://github.com/julio-cezar-s/Mini-Blocos/tree/main/.github/workflows)
- [Histórico de commits](https://github.com/julio-cezar-s/Mini-Blocos/commits/main)
- [Jogar Mini-Blocos](https://julio-cezar-s.github.io/Mini-Blocos/)
