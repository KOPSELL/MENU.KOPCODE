# Impressora Bluetooth pelo celular (58 mm)

Em **Painel → Pedidos → Impressora Bluetooth pelo celular**, escolha:

- **Bluetooth direto (Android Chrome):** ligue a impressora com papel e Bluetooth; busque e selecione a impressora; envie o teste e confirme depois que o papel sair corretamente. O navegador precisa de HTTPS e de um canal BLE compatível com ESC/POS. A seleção fica salva por loja no navegador. Se necessário, use Reconectar.
- **RawBT (Android):** alternativa para modelos Bluetooth clássico. Pareie a térmica no Android, instale/configure o RawBT e selecione 58 mm. Envie o teste e confirme a ativação.
- **iPhone/iPad:** o Safari não expõe Web Bluetooth. Use POSPrinter, conforme o manual do equipamento, e copie a comanda pelo botão no detalhe do pedido para colar no modo texto, se o aplicativo permitir.

A impressão pelo celular é manual pelo botão de cada pedido. A impressão automática do computador permanece independente. Para evitar comandas duplicadas, não envie uma segunda via se outro dispositivo já imprimiu.

Um envio bem-sucedido de dados não confirma impressão física. Se o BLE falhar durante o envio, confira o papel antes de repetir. Modelos portáteis com protocolo próprio ou somente SPP não são garantidos pelo modo direto. O anúncio da impressora não identifica os UUIDs nem o firmware, portanto a compatibilidade direta deve ser validada no equipamento.

Teste do transporte: Node 22.18+ / 24, `node --test tests/bluetoothPrinter.test.mjs`.
