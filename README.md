# RPG Virtual Phone

Um smartphone virtual para campanhas de RPG de mesa (investigação, terror, mistério). O mestre controla tudo por uma central; cada jogador usa o próprio celular simulado, sincronizado em tempo real.

Feito em HTML, CSS e JavaScript puro (módulos ES), sem PHP e sem etapa de build.

## Estrutura

```
index.html              página única (rotas: #mestre e #jogador)
css/base.css            início, formulários, estilos gerais
css/phone.css           o aparelho (moldura, telas, apps, animações)
css/master.css          a Central do mestre
js/config.js            configuração do Firebase (opcional)
js/backend.js           camada de dados: Firebase, banco do Claude ou modo local
js/phone.js             o celular do jogador (todos os apps)
js/master.js            a Central de controle
js/demo.js              modelos, papéis de parede, ilustrações e o caso de demonstração
js/util.js              utilidades: sons sintetizados, ícones, markdown, texto corrompido
js/app.js               rotas, login do mestre, entrada do jogador
firebase/*.rules        regras de segurança do Firestore e do Storage
firebase.json           configuração para o Firebase Hosting
```

## Três formas de rodar

O site escolhe sozinho o armazenamento:

1. **Firebase** — quando `js/config.js` tem uma `apiKey`. É o modo para jogar de verdade, cada pessoa no seu aparelho.
2. **Banco do Claude** — quando o site está publicado como artifact no Claude. Funciona em tempo real para quem tem acesso ao artifact como Colaborador (Contributor) ou acima.
3. **Modo local** — em qualquer outro caso. Os dados ficam no navegador; abra o mestre em uma aba e o jogador em outra para testar.

## Configurar o Firebase (gratuito)

1. Acesse https://console.firebase.google.com e crie um projeto.
2. **Authentication → Sign-in method**: ative **Anônimo** (jogadores) e **E-mail/senha** (mestre).
3. **Firestore Database**: crie o banco (modo produção).
4. **Storage** (opcional): ative para enviar áudios, vídeos e PDFs. Em projetos novos o Google exige o plano Blaze (pago por uso, com cota grátis). Sem Storage, fotos ainda funcionam — são compactadas e guardadas no banco.
5. **Configurações do projeto → Seus apps → Web**: registre um app e copie o objeto `firebaseConfig` para `js/config.js`.
6. Publique as regras e o site com a Firebase CLI:
   ```
   npm install -g firebase-tools
   firebase login
   firebase use --add            # escolha o projeto
   firebase deploy               # hosting + regras do Firestore e Storage
   ```
   (Também dá para hospedar em GitHub Pages, Netlify etc. — publique as regras de `firebase/` pelo console.)
7. **Authentication → Settings → Authorized domains**: adicione o domínio onde o site está (ex.: `beatrizxx06.github.io`). Sem isso, o login não funciona.
8. Sem a Firebase CLI, publique as regras pelo console: copie `firebase/firestore.rules` em **Firestore → Regras** e `firebase/storage.rules` em **Storage → Regras**, e clique em Publicar.
9. Abra o site, toque em **Sou o mestre** e entre com e-mail e senha. **A primeira conta de e-mail que entrar vira o mestre** (fica gravada em `cfg/master`). Em seguida crie a senha da central.

## Segurança

- **Firebase**: as regras em `firebase/firestore.rules` garantem que só o mestre lê e altera salas e celulares; cada jogador (conta anônima) acessa apenas `ph/{seu uid}` e o que está dentro dele. Um jogador não consegue ler o celular de outro nem a configuração do mestre.
- **Claude**: o artifact declara regras equivalentes — a Central só abre para o dono/editores; cada jogador lê e grava apenas o próprio aparelho.
- **Modo local**: é só para teste num navegador; a senha da central é a única proteção.
- A senha da central é guardada como hash SHA‑256.

## Como jogar

1. O mestre cria uma sala (ou a **sala de demonstração**, que já vem com um caso pronto, um celular de teste e um celular preparado com o código de resgate `HELENA`).
2. Os jogadores abrem o site, tocam em **Sou jogador** e digitam o código da sala. Opcionalmente, digitam o código de um celular preparado pelo mestre.
3. No celular, o jogador não vê nenhuma interface administrativa. Para trocar de sala, toque três vezes no canto inferior esquerdo da tela.

## Recursos

**Central do mestre**: salas e jogadores, celulares preparados com código de resgate, alternar entre celulares, enviar para um ou para todos, espelho ao vivo do celular, Central de eventos (tocar, vibrar, ligação, notificação urgente/falsa, bloquear/desbloquear, mensagem na tela bloqueada, papel de parede, horário fictício, digitando…, perda/restauração de sinal, falha na tela, bateria, desligar/ligar/reiniciar), agendamento por atraso ou data, mensagens (texto, áudio sintético ou de arquivo, imagem, anônimas, corrompidas, que desaparecem, já apagadas, programadas, como enviadas pelo jogador), contatos com falas para quando o jogador ligar, histórico de chamadas, galeria com álbuns, filtros e metadados fictícios, arquivos e pastas com senha, documentos confidenciais e ocultos, páginas e notícias fictícias com busca personalizada, notas, calendário com lembretes e compromissos misteriosos, gravações, pistas, aparência do aparelho (4 modelos), permissões, temas, fontes, ícones, sons, apps secretos e personalizados, registro de ações, backup/exportação/importação.

**Celular do jogador**: tela de carregamento, bloqueio por deslizar/PIN/senha/padrão com mensagem de erro personalizada, notificações com som e vibração, painel de notificações com atalhos, apps recentes, Telefone (recentes, contatos, teclado, ligações simuladas com legendas e voz), Mensagens (status de entrega/leitura, áudios, fotos, gravação de voz), Galeria, Arquivos, Internet, Notas, Calendário, Gravador, Pistas (marcar qualquer foto/arquivo/nota/mensagem como pista, revelar ||trechos escondidos||), Configurações, modo investigação.

## Formatação de textos

Notas, documentos, páginas e apps personalizados aceitam:

```
# Título          **negrito**   *itálico*   ~~riscado~~
- item de lista   [ ] tarefa    [x] feita    > citação
[texto do link](site-ficticio.com/pagina)
||trecho escondido — vira pista ao ser revelado||
```

## Observações

- Sons são sintetizados no navegador (sem arquivos). Navegadores exigem um toque na tela antes de tocar sons.
- A voz das ligações e áudios simulados usa a síntese de fala do aparelho (pt‑BR quando disponível).
- No modo local, arquivos são limitados a 2,5 MB; no Firebase, a 25 MB.
