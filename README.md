# Inventário Rotativo · Mobit

Site estático (GitHub Pages) com 3 abas: **Dashboard**, **Contagens** e **Lançar contagem**.
Saldo vem da planilha *Consulta Saldo Estoque* (Protheus); as contagens ficam num banco gratuito (Supabase).

## Regra do saldo congelado
- Ao lançar a 1ª contagem, o saldo do sistema daquele momento é gravado na linha (`saldo_snap`).
- Importar um saldo novo **nunca** altera linhas já gravadas (nem as conferidas, nem as em conferência).
- Linha **conferida** (🔒): contagem = saldo, ou 3ª contagem lançada, ou fechada manualmente.
- Nova conferência do mesmo item cria uma **nova rodada** com o saldo atual do Protheus.
- A coluna "Saldo Protheus hoje" avisa quando o saldo mudou depois da contagem.

## Publicar (uma vez)
1. **GitHub**: crie um repositório (ex.: `inventario-rotativo`) e suba todo o conteúdo desta pasta (inclusive `.nojekyll`).
2. Repositório → *Settings → Pages* → *Source: Deploy from a branch* → `main` / `(root)` → Save. O link sai em ~1 min.
3. **Supabase** (grátis): crie um projeto em supabase.com → *SQL Editor* → cole `supabase-setup.sql` → Run.
4. *Authentication → Users → Add user*: crie e-mail/senha para cada conferente (marque *Auto Confirm*).
   Em *Authentication → Sign In / Providers → Email* desligue "Allow new users to sign up".
5. *Project Settings → API*: copie **Project URL** e **anon public key** para o `config.js`, commit e push.
6. Abra o site, entre, vá em ⚙ **Configurações** e importe o saldo (e, se quiser, a planilha antiga de outubro).

Sem preencher o `config.js` o site roda em modo local (dados só no navegador) — útil para testar.

## Rotina
- Início do dia (ou quando quiser): ⚙ → importar a *Consulta Saldo Estoque* atualizada.
- Conferentes: aba **Lançar contagem** (busca por código/descrição, aceita leitor de código de barras + Enter).
- Divergência → item fica "Em conferência" e aparece em *Aguardando recontagem* no Dashboard.
