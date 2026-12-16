/* ------------------------------------------------------------------
   CONFIGURAÇÃO DO BANCO (Supabase)
   1) Crie o projeto grátis em https://supabase.com
   2) Rode o arquivo supabase-setup.sql no "SQL Editor" do projeto
   3) Em Project Settings > API copie a "Project URL" e a chave "anon public"
   4) Cole abaixo e faça commit no GitHub.

   Se deixar vazio, o site funciona em MODO LOCAL (dados só no navegador
   de quem está usando) — bom para testar antes de ligar o banco.

   A chave "anon" pode ficar pública: quem manda no acesso são as regras
   (RLS) do supabase-setup.sql, que exigem login.
------------------------------------------------------------------- */
window.APP_CONFIG = {
  SUPABASE_URL: "https://ygpihyffrlmnelzqxkht.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_MmrWqwfQVktwCwylKwmheQ_fB2Vw1ta"
};
