// Gera public/config.js a partir das variáveis de ambiente da Vercel.
// A chave "anon" é pública por natureza; a segurança vem do RLS e das funções SQL.
const fs = require('fs');
const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey } = process.env;
if (!url || !anonKey) { console.error('Defina SUPABASE_URL e SUPABASE_ANON_KEY'); process.exit(1); }
if (anonKey.startsWith('sb_secret_') || /service_role/.test(Buffer.from((anonKey.split('.')[1]||''),'base64').toString()))
  { console.error('ERRO: você colou a service_role. Use a chave anon/publishable.'); process.exit(1); }
fs.writeFileSync('public/config.js', `window.APP_CONFIG=${JSON.stringify({ url, anonKey })};`);
console.log('config.js gerado.');
