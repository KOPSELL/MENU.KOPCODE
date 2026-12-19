# Impressora Bluetooth pelo celular (58 mm)

Em **Painel → Pedidos → Impressora Bluetooth pelo celular**, escolha:

- **Bluetooth direto (Android Chrome):** ligue a impressora com papel e Bluetooth; busque e selecione a impressora; envie o teste e confirme depois que o papel sair corretamente. O navegador precisa de HTTPS e de um canal BLE compatível com ESC/POS. A seleção fica salva por loja no navegador. Se necessário, use Reconectar.
- **RawBT (Android):** alternativa para modelos Bluetooth clássico. Pareie a térmica no Android, instale/configure o RawBT e selecione 58 mm. Envie o teste e confirme a ativação.
- **iPhone/iPad:** o Safari não expõe Web Bluetooth. Use POSPrinter, conforme o manual do equipamento, e copie a comanda pelo botão no detalhe do pedido para colar no modo texto, se o aplicativo permitir.

## Impressão automática no Android
Na modalidade **Impressão em tempo real**, depois de testar a impressora BLE, ative **Impressão automática**. Somente novos pedidos recebidos após a ativação são elegíveis. Mantenha o painel aberto e visível, celular desbloqueado, internet e Bluetooth ligados. O botão manual continua disponível e pede confirmação apenas para uma segunda via ou após um envio incerto.

A fila tenta reconectar à impressora previamente autorizada quando o navegador oferece essa capacidade, sem abrir seletor. Se a permissão não estiver disponível, reconecte pelo painel. Pausar mantém os pedidos pendentes; cancelar pendentes não cancela o pedido. A deduplicação é por pedido no navegador, com Web Locks entre abas e registro persistente antes do primeiro pacote. Se houver falha durante a transmissão ou o navegador fechar nesse momento, o pedido fica para revisão manual, sem reenvio automático. A aplicação não consegue confirmar a impressão física.

Configure **somente um dispositivo de impressão automática por loja**. A fila do computador continua independente; não há deduplicação entre celulares ou PCs distintos nem após limpar os dados do navegador. RawBT continua manual pois o Chrome restringe a abertura de apps externos sem interação do usuário.

Um envio bem-sucedido de dados não confirma impressão física. Se o BLE falhar durante o envio, confira o papel antes de repetir. Modelos portáteis com protocolo próprio ou somente SPP não são garantidos pelo modo direto. O anúncio da impressora não identifica os UUIDs nem o firmware, portanto a compatibilidade direta deve ser validada no equipamento.

Teste do transporte: Node 22.18+ / 24, `node --test tests/bluetoothPrinter.test.mjs`.
