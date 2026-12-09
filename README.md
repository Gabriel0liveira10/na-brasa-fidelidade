# Cartão Fidelidade Digital — Na Brasa Brazilândia

## Arquitetura
- **Frontend**: página única (`public/index.html`), HTML + JS puro, navegação por `#/`, `#/cliente`, `#/loja`, `#/loja/c/<id>`, `#/loja/config`.
- **Backend**: Supabase (Postgres + Auth + Realtime). Toda regra de negócio roda **no servidor**, em funções SQL `SECURITY DEFINER` que checam `is_admin()`:
  `carimbar`, `desfazer_carimbo`, `resgatar`, `reivindicar_primeiro_admin`, `cliente_por_telefone`.
- **Segurança**: RLS em todas as tabelas. Visitante anônimo não lê `clientes`, `historico` nem `administradores`. O admin não consegue alterar carimbos direto na tabela (só pelas funções, com limite de 10, travas de concorrência e histórico).
- **Tempo real**: a tabela `cartoes_publicos` guarda só `codigo` aleatório + carimbos + resgates + data, sem nome, telefone ou endereço. Um gatilho a mantém sincronizada e o Realtime avisa a página do cliente.

| Tabela | Conteúdo | Quem lê |
|---|---|---|
| clientes | nome, telefone único, endereço, carimbos, resgates, último carimbo, código | só admin |
| historico | data, tipo, descrição, valor, carimbos após, desfeito | só admin |
| configuracoes | WhatsApp da loja | todos (é público) |
| administradores | usuários autorizados e papel | o próprio admin |
| cartoes_publicos | código + contadores (sem dados pessoais) | todos |

## Publicar (grátis)

### 1. Supabase
1. Crie conta em supabase.com → **New project** (anote a senha do banco).
2. **SQL Editor → New query**, cole `supabase/schema.sql` e clique **Run**.
3. **Authentication → Sign In / Providers → Email**: deixe ativado. Para o primeiro acesso ser imediato, desative **Confirm email** (ou confirme pelo e-mail recebido).
4. **Project Settings → API**: copie a **Project URL** e a chave **anon / publishable**.

### 2. GitHub
1. Crie um repositório (pode ser privado) e envie esta pasta (`supabase/`, `public/`, `build.js`, `vercel.json`, `.env.example`, `.gitignore`, `README.md`). Pelo site: **Add file → Upload files**.

### 3. Vercel
1. vercel.com → entre com o GitHub → **Add New → Project** → importe o repositório.
2. Framework Preset: **Other** (o `vercel.json` já define build e pasta).
3. **Environment Variables**: `SUPABASE_URL` e `SUPABASE_ANON_KEY` → **Deploy**.
4. O link final aparece no painel (ex.: `https://na-brasa-fidelidade.vercel.app`). Dá para trocar o nome em Settings → Domains.

### 4. Primeiro uso
1. Abra o site → **Área da Loja** → crie o e-mail e a senha do administrador (vira o "dono").
2. **Depois disso**, no Supabase, desative **Authentication → Sign In / Providers → Allow new users to sign up**. Mesmo sem isso, novos cadastros não ganham acesso, mas assim fica mais limpo.
3. **Configurações** → informe o WhatsApp da loja (ex.: 55 61 99999-9999).
4. Para adicionar outro funcionário: crie o usuário em Authentication → Users → **Add user**, copie o UID e rode
   `insert into administradores(user_id) values ('UID-AQUI');`

> Supabase Free pausa projetos sem uso por 7 dias. Com a loja usando todo dia, isso não acontece; se pausar, basta clicar em **Restore** no painel.

## ⚠️ Risco do acesso só por telefone
Quem souber (ou adivinhar) o telefone de um cliente vê **o primeiro nome e a contagem de carimbos** dele. Telefone, sobrenome, endereço e histórico nunca são expostos, e ninguém consegue alterar carimbos sem login da loja. Para um cartão fidelidade, esse risco costuma ser aceitável, mas avise os clientes.

Para eliminar o risco, ative **código por SMS** (Supabase → Authentication → Phone, com Twilio/MessageBird, **pago por SMS**) e troque o login do cliente por `sb.auth.signInWithOtp({ phone })`. Também é possível exigir um PIN entregue na loja. Não ative a verificação sem antes testar o custo do SMS.

## Nunca faça
- Nunca coloque a chave `service_role` no site, no GitHub ou na Vercel. O `build.js` recusa essa chave.
