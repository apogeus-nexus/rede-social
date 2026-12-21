# Entrar com Google: o que só você pode fazer

Este documento é para o Igor. São os passos que só quem é dono da conta Google pode dar. Nenhum agente criou nada no
Google, no Secret Manager ou na Vercel. Enquanto estes passos não forem feitos, **o botão do Google não aparece em
nenhuma tela de nenhuma comunidade** e tudo continua como hoje (e-mail e senha).

Faça um passo de cada vez, na ordem. Não pule nenhum.

## Antes de começar

- Você vai usar o Google Cloud (console.cloud.google.com) com a conta Google da empresa.
- Você vai precisar do **endereço da plataforma** em produção (o mesmo valor de `PLATFORM_HOST`). Hoje ele termina em
  `vercel.app`. Funciona, mas veja o passo 9: o ideal é um domínio de verdade.
- Nada deste documento guarda segredo. O segredo do Google vai direto para o Secret Manager (passo 7) e para mais
  nenhum lugar.

## Os passos

1. **Criar o projeto no Google Cloud.** No console, escolha "Novo projeto" (ou use um projeto que já seja da empresa).
   Dê um nome que você reconheça, por exemplo "Rede Social login". Um projeto serve a plataforma inteira: não existe um
   por comunidade.

2. **Abrir a tela de consentimento.** Menu "APIs e serviços", depois "Tela de permissão OAuth" (às vezes aparece como
   "Google Auth Platform"). Escolha o tipo de usuário **Externo**.

3. **Preencher a tela de consentimento.** Nome do app (o que a pessoa lê quando o Google pergunta se pode entrar),
   e-mail de suporte e e-mail de contato do desenvolvedor. Pode deixar logo e links em branco por enquanto.

4. **Marcar só as três permissões básicas.** Em "Escopos", deixe somente `openid`, e-mail e perfil (`.../auth/userinfo.email`
   e `.../auth/userinfo.profile`). Não adicione nenhuma outra. Com só essas três, o Google **não** pede análise do app.

5. **PUBLICAR o app.** Na tela de consentimento, aperte "Publicar app" e confirme. O status tem de ficar escrito
   **"Em produção"**. Se ficar "Em teste", o Google deixa entrar só 100 pessoas que você cadastrou à mão e as
   permissões vencem sozinhas depois de 7 dias. O erro só aparece depois do lançamento, como "ninguém consegue entrar".
   Anote a data e o texto do status que você viu: é uma linha do ledger (14-MANUAL-PROOFS.md).

6. **Criar a credencial.** "Credenciais", "Criar credenciais", "ID do cliente OAuth". Tipo: **Aplicativo da Web**.
   Em "URIs de redirecionamento autorizados" coloque **estes dois endereços**, exatamente assim:
   - `https://<endereço da plataforma>/auth/google/callback` (o de produção);
   - `http://localhost:3000/auth/google/callback` (o da sua máquina, para testar à mão).

   Não existe um endereço por comunidade: é um só, para todas. Nada de "origens JavaScript autorizadas": deixe em branco.
   Salve. O Google mostra o **ID do cliente** e a **chave secreta**.

7. **Guardar a chave secreta no Secret Manager.** No projeto da GCP onde roda a API, crie o segredo com o nome exato
   **`google-client-secret-prod`** e cole a chave secreta como valor. Não coloque a chave em arquivo, em mensagem, no
   GitHub nem na Vercel.

8. **Avisar que o segredo existe.** Diga ao desenvolvedor (ou ao agente) que o segredo `google-client-secret-prod`
   já está criado, e passe o **ID do cliente** (ele não é segredo). Só com o segredo criado é que o arquivo de deploy
   pode ligar o segredo na API. Se o arquivo de deploy apontar para um segredo que ainda não existe, a API nova **não
   sobe**. Por isso a ordem importa: segredo primeiro, arquivo de deploy depois.

9. **Recomendado: um domínio de verdade.** O Google só mostra o nome e o logo do app na tela de consentimento depois
   que o domínio é verificado, e um endereço `vercel.app` não pode ser verificado. Funciona sem isso (a pessoa vê o
   nome do projeto), mas fica mais confiável com o domínio da empresa. Se você trocar o endereço da plataforma
   depois, **adicione o novo endereço de retorno** no passo 6 (não precisa apagar o antigo).

10. **Um endereço a mais para cada ambiente novo.** Se um dia existir outro ambiente (homologação, outro domínio da
    plataforma), volte à credencial e **adicione mais um** endereço `https://<endereço>/auth/google/callback`. É um
    endereço por ambiente, nunca um por comunidade.

## Quanto tempo demora

O Google pode levar **de alguns minutos a algumas horas** para aceitar uma mudança de credencial ou de endereço de
retorno. Se o botão leva à tela do Google e ela diz "redirect_uri_mismatch", confira o endereço digitado e espere um
pouco antes de mexer de novo.

## Onde fica cada coisa

| O quê | Onde fica | É segredo? |
|-------|-----------|------------|
| ID do cliente | configuração simples da API | não |
| Endereço de retorno | configuração simples da API | não |
| Chave secreta | só no Secret Manager, com o nome `google-client-secret-prod` | **sim** |

Nada disso fica neste repositório. A Vercel (o site) não recebe nenhum dos três.

## Como saber que deu certo

1. O status do app no console do Google diz **"Em produção"**.
2. A credencial é do tipo "Aplicativo da Web" e tem os dois endereços de retorno.
3. O segredo `google-client-secret-prod` existe no Secret Manager.
4. Depois que o desenvolvedor publicar a versão: na tela de **entrar** de uma comunidade aparece o botão
   "Entrar com Google", e na tela de **criar conta** aparece "Criar conta com Google".
5. A tela de entrar da **plataforma** (o endereço da plataforma, não o de uma comunidade) continua **sem** o botão.
6. Você entra com uma conta Google de teste e cai no "Início" da comunidade.

Os testes que só você consegue fazer (conta Google de verdade, o iPhone com o app instalado, o tempo que a volta
demora) estão no arquivo `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-MANUAL-PROOFS.md`. Cada linha
começa como "pending" e só você a marca, com a sua evidência e a sua data.
