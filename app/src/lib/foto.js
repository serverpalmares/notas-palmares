import { supabase, rpc } from './supabase';

// Fotos dos alunos: bucket privado "fotos-alunos" (toda a equipe vê; só Secretaria/admin gravam).
const BUCKET = 'fotos-alunos';
const cache = new Map(); // path -> { url, expira }

export async function urlFoto(path) {
  if (!path) return null;
  const c = cache.get(path);
  if (c && c.expira > Date.now()) return c.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  cache.set(path, { url: data.signedUrl, expira: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

// Várias fotos de uma vez (carômetro): { path: url }
export async function urlsFotos(paths) {
  const res = {};
  const faltam = [];
  [...new Set(paths.filter(Boolean))].forEach((p) => {
    const c = cache.get(p);
    if (c && c.expira > Date.now()) res[p] = c.url; else faltam.push(p);
  });
  for (let i = 0; i < faltam.length; i += 100) {
    const lote = faltam.slice(i, i + 100);
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(lote, 3600);
    if (error) continue;
    (data || []).forEach((d) => {
      if (d.signedUrl && d.path) {
        res[d.path] = d.signedUrl;
        cache.set(d.path, { url: d.signedUrl, expira: Date.now() + 50 * 60 * 1000 });
      }
    });
  }
  return res;
}

// Reduz para no máximo 600 px (lado maior) e converte em JPEG
function reduzir(arquivo) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 600;
      const esc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * esc);
      c.height = Math.round(img.height * esc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível ler a imagem'))), 'image/jpeg', 0.85);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Arquivo de imagem inválido'));
    img.src = URL.createObjectURL(arquivo);
  });
}

export async function enviarFoto(alunoId, arquivo, pathAnterior) {
  if (!arquivo.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem (JPG ou PNG).');
  const blob = await reduzir(arquivo);
  const path = `${alunoId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error('Erro ao enviar a foto: ' + error.message);
  const r = await rpc('aluno_foto_definir', { p_aluno_id: alunoId, p_path: path });
  if (r?.ok === false) throw new Error(r.erro);
  if (pathAnterior) await supabase.storage.from(BUCKET).remove([pathAnterior]);
  return path;
}

export async function removerFoto(alunoId, path) {
  const r = await rpc('aluno_foto_definir', { p_aluno_id: alunoId, p_path: null });
  if (r?.ok === false) throw new Error(r.erro);
  if (path) await supabase.storage.from(BUCKET).remove([path]);
}
