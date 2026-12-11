# Menu Kopcode

Aplique a migração de planos após a central do cliente. Publique menu-billing com MERCADO_PAGO_ACCESS_TOKEN do vendedor no Supabase do Menu. Não exponha o token em VITE. A função autentica o titular pelo JWT e verifica o pagamento pela API do provedor antes de creditar. A notificação é definida por preferência.

O teste dura 14 dias. Restaurantes anteriores mantêm acesso até a primeira compra. Cada pagamento único confirmado libera 30 dias. A troca substitui o saldo anterior. A renovação do mesmo plano soma prazo. Não há débito recorrente. Estornos exigem revisão manual.

Os avisos via n8n permanecem desativados até configurar o destino autorizado, a função menu-status e o mapeamento de instâncias. Mantenha VITE_MENU_ALERTS desligada até validar o fluxo. 
