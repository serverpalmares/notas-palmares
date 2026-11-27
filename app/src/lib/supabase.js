import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder';

export const supabase = createClient(url, key, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});

// ---------- helpers estilo v0.1 ----------

export async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw new Error(error.message || 'Erro na chamada ' + nome);
  return data;
}

export function tabela(nome, montar) {
  let q = supabase.from(nome).select();
  if (montar) q = montar(q);
  return q.then(({ data, error }) => {
    if (error) throw new Error(error.message);
    return data || [];
  });
}

export function gravar(nome, acao) {
  return acao(supabase.from(nome)).then(({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  });
}
