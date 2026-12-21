# MENU.KOPCODE

Plataforma de cardápio digital e pedidos para restaurantes, com painel administrativo responsivo e página pública por restaurante.

## Recursos implementados

- Cadastro do responsável e criação automática do restaurante.
- Login por e-mail e senha via Supabase Auth.
- Painel do restaurante: visão geral, pedidos, produtos, categorias, identidade visual e planos.
- Cadastro/edição/exclusão de produtos, preços, descrições, disponibilidade e imagens.
- Logotipo, capa, descrição, WhatsApp, endereço e cor de destaque do restaurante.
- Página pública em `/m/slug-do-restaurante`, com busca, categorias, sacola e checkout mobile-first.
- Plano Essencial: prepara o pedido e abre o WhatsApp do restaurante com a mensagem preenchida.
- Plano Pedidos Pro e Gestão Completa: grava pedidos no banco, painel com atualização em tempo real e impressão manual de comanda.
- Três planos permanecem gratuitos durante a fase inicial.
- Isolamento multi-restaurante com políticas RLS e mídia por pasta de restaurante.

## Configuração Supabase

1. Crie um projeto Supabase.
2. Abra SQL Editor e execute todo o conteúdo de `supabase/schema.sql`.
3. Em Authentication > Providers > Email, habilite e-mail/senha e desative **Confirm email** para este fluxo inicial. O cadastro provisiona o restaurante logo após o Supabase criar a sessão; com confirmação de e-mail ativa, o provisionamento ainda precisa ser adaptado para acontecer após a confirmação.
4. Copie `.env.example` para `.env.local` e preencha:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (ou `VITE_SUPABASE_PUBLISHABLE_KEY`)
5. Instale dependências e execute `npm install`, depois `npm run dev`.

## Atualização de segurança para bancos já criados

Se o banco já foi configurado antes desta atualização, execute também o arquivo
`supabase/migrations/202611020001_security_hardening.sql` no SQL Editor do Supabase.
Em instalações novas, basta executar o `supabase/schema.sql` atualizado.

Essa proteção remove a criação direta de pedidos por clientes e exige o checkout
atômico que valida os produtos e recalcula os preços no banco. Também impede que
um produto seja associado a uma categoria de outro restaurante e oculta o
identificador interno do proprietário nas consultas públicas anônimas.

## Deploy Vercel

Importe este repositório na Vercel, configure as mesmas variáveis de ambiente e publique. O `vercel.json` já contém rewrite para rotas SPA.

## Observações de produção

- Nunca coloque a `service_role` key no frontend.
- O plano Básico encaminha o carrinho ao WhatsApp e não grava pedido no painel.
- O plano Pro/Completo grava pedidos e notifica o painel aberto via Supabase Realtime. A permissão de notificações do navegador é solicitada pelo botão de sino.
- A impressão é iniciada pelo navegador com a função imprimir comanda; impressão térmica automática em segundo plano exige um agente local/serviço de impressão e configuração específica da impressora.
- Notificações push de novos pedidos: na Central de pedidos, ative neste dispositivo e envie um teste. O service worker recebe eventos do backend mesmo com o painel fechado, quando o navegador/SO permite. A ação Imprimir abre a comanda autenticada; confirme o botão de impressão para iniciar RawBT ou Bluetooth. Nenhum dado do cliente é incluído na notificação. A migração `20261221164521_menu_order_push_notifications.sql` e a Edge Function `menu-order-push` são necessárias; as chaves VAPID são geradas e mantidas no banco com acesso exclusivo de service_role. Não é necessário OneSignal.
- Nesta fase, todos os planos são gratuitos. Não há cobrança ou gateway de pagamento ligado.

## Stack

React, TypeScript, Vite, Supabase Auth/Database/Storage/Realtime, Lucide.

### Diagnóstico de push em segundo plano
- O backend já usa Web Push/VAPID (Google FCM no Chrome, APNs no Safari), sem OneSignal. O estado `sent` indica aceitação pelo provedor, não confirmação de exibição pelo aparelho.
- Na Central de pedidos, reative as notificações se necessário. **Testar com painel fechado** agenda um teste no servidor após 20 segundos; feche a aba normalmente e bloqueie a tela. Não force a parada do Chrome. Confira notificações na tela bloqueada, modo Não Perturbe, permissões do navegador/site e atividade em segundo plano/bateria. Instale o app pelo painel para facilitar o acesso; no iPhone, a instalação na tela inicial é necessária.
- A ação Imprimir/um toque no aviso abre a comanda autenticada; a impressão permanece manual quando necessário e usa os métodos existentes. Nunca se imprime automaticamente pelo service worker.
- Para publicar a versão com teste atrasado, implante a Edge Function `menu-order-push` antes do frontend; nenhuma nova migração é necessária.
- Validação local: `npm run build` e `node --test tests/*.test.mjs`. Valide a exibição real no aparelho com o teste atrasado.
