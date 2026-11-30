-- ============================================================
-- 1900_cadastro_boletim.sql — Lote 2 (30/11/2026)
-- ============================================================
-- 1. Conselho é a média final do bimestre (acréscimo e bônus deixam de somar
--    quando há conselho; continuam registrados para análise).
-- 2. Cadastro do aluno como base principal: Pai, Mãe e Outro responsável
--    (nome, e-mail, telefone 1 e 2, endereço por campos, "endereço do aluno",
--    responsável financeiro/pedagógico) + foto (Storage privado).
--    Contatos: Secretaria, coordenação e admin. Foto: toda a equipe.
-- 3. Boletins: boletim_matricula (um aluno, todas as matérias visíveis
--    para quem pede, com prova/contínuas/recuperação/conselho/acréscimo/bônus)
--    e mapa_turma_todos (turma inteira, 1º–4º bimestre + anual).
-- Idempotente.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Conselho = média final
-- ------------------------------------------------------------
create or replace function calc_bimestre(p_diario_id bigint, p_bimestre int default null)
returns table (
  matricula_id     bigint,
  bimestre         int,
  nota_bimestral   numeric,
  nota_continuas   numeric,
  nota_recuperacao numeric,
  media_calculada  numeric,
  apos_recuperacao numeric,
  conselho         numeric,
  acrescimo        numeric,
  bonus            numeric,
  media_final      numeric,
  origem           text
)
language sql stable security definer set search_path = public as $$
  with d as (
    select id, turma_id, ano_letivo, peso_bimestral as pb, peso_continuas as pc
    from diarios where id = p_diario_id
  ),
  pac as (
    select n.matricula_id as mat, av.bimestre as bim, p.bloco, p.codigo, p.percentual,
           sum(av.peso * n.valor) / sum(av.peso) as nota
    from avaliacoes av
    join pacotes p on p.id = av.pacote_id
    join notas n on n.avaliacao_id = av.id and n.valor is not null
    where av.diario_id = p_diario_id and av.peso > 0
      and (p_bimestre is null or av.bimestre = p_bimestre)
    group by 1, 2, 3, 4, 5
  ),
  blocos as (
    select mat, bim, bloco, sum(nota * percentual) / sum(percentual) as nota
    from pac where percentual > 0
    group by 1, 2, 3
  ),
  piv as (
    select mat, bim,
           max(nota) filter (where bloco = 'bimestral')   as nb,
           max(nota) filter (where bloco = 'continuas')   as nc,
           max(nota) filter (where bloco = 'recuperacao') as nr
    from blocos group by 1, 2
  ),
  aj as (
    select distinct on (a.matricula_id, a.bimestre, a.tipo)
           a.matricula_id as mat, a.bimestre as bim, a.tipo, a.valor
    from ajustes a
    where a.diario_id = p_diario_id and (p_bimestre is null or a.bimestre = p_bimestre)
      and a.tipo in ('conselho', 'acrescimo', 'bonus')
    order by a.matricula_id, a.bimestre, a.tipo, a.created_at desc, a.id desc
  ),
  ajp as (
    select mat, bim,
           max(valor) filter (where tipo = 'conselho')  as cons,
           max(valor) filter (where tipo = 'acrescimo') as acr,
           max(valor) filter (where tipo = 'bonus')     as bon
    from aj group by 1, 2
  )
  select m.id, b.b,
         round(p.nb, 2), round(p.nc, 2), round(p.nr, 2),
         round(x1.mc, 2), round(x2.ar, 2),
         ajp.cons, ajp.acr, ajp.bon,
         round(x4.fin, 2),
         case when ajp.cons is not null then 'conselho'
              when x2.ar is distinct from x1.mc then 'recuperacao'
              when x1.mc is not null then 'calculada' end
  from d
  join matriculas m on m.turma_id = d.turma_id and m.ano_letivo = d.ano_letivo
  cross join generate_series(1, 4) b(b)
  left join piv p on p.mat = m.id and p.bim = b.b
  left join ajp on ajp.mat = m.id and ajp.bim = b.b
  cross join lateral (select case when d.pb = 0 then p.nc
                                  when d.pc = 0 then p.nb
                                  when p.nb is not null and p.nc is not null then p.nb * d.pb + p.nc * d.pc
                                  else coalesce(p.nb, p.nc) end as mc) x1
  cross join lateral (select case when p.nr is not null and x1.mc < 50
                                  then least(50, greatest(x1.mc, p.nr))
                                  else x1.mc end as ar) x2
  cross join lateral (select coalesce(ajp.cons, x2.ar) as res) x3
  -- 30/11/2026: com conselho, a nota do conselho é a média final (acréscimo e bônus não somam,
  -- mas continuam registrados e aparecem para a coordenação na análise)
  cross join lateral (select case when ajp.cons is not null then least(100, ajp.cons)
                                  when x3.res is null then null
                                  else least(100, x3.res + coalesce(ajp.acr, 0) + coalesce(ajp.bon, 0)) end as fin) x4
  where p_bimestre is null or b.b = p_bimestre;
$$;
-- ------------------------------------------------------------
-- 2. Cadastro do aluno
-- ------------------------------------------------------------
alter table alunos add column if not exists foto_path text;
alter table alunos add column if not exists foto_em timestamptz;

alter table responsaveis add column if not exists papel text;
alter table responsaveis drop constraint if exists responsaveis_papel_ok;
alter table responsaveis add constraint responsaveis_papel_ok check (papel is null or papel in ('pai', 'mae', 'outro'));
alter table responsaveis add column if not exists telefone2 text;
alter table responsaveis add column if not exists cep text;
alter table responsaveis add column if not exists logradouro text;
alter table responsaveis add column if not exists numero text;
alter table responsaveis add column if not exists complemento text;
alter table responsaveis add column if not exists bairro text;
alter table responsaveis add column if not exists cidade text;
alter table responsaveis add column if not exists uf text;
alter table responsaveis add column if not exists endereco_do_aluno boolean not null default false;
alter table responsaveis add column if not exists origem text not null default 'secretaria';  -- 'secretaria' | 'campanha' | 'importacao'
alter table responsaveis add column if not exists atualizado_em timestamptz not null default now();
alter table responsaveis add column if not exists atualizado_por uuid references usuarios(id);
create unique index if not exists uq_responsaveis_papel on responsaveis(aluno_id, papel) where papel is not null;
create unique index if not exists uq_responsaveis_end_aluno on responsaveis(aluno_id) where endereco_do_aluno;

drop trigger if exists audit_responsaveis on responsaveis;
create trigger audit_responsaveis after insert or update or delete on responsaveis
  for each row execute function fn_auditoria();
drop trigger if exists audit_alunos_dados on alunos_dados;
create trigger audit_alunos_dados after insert or update or delete on alunos_dados
  for each row execute function fn_auditoria();
drop trigger if exists audit_alunos on alunos;
create trigger audit_alunos after insert or update or delete on alunos
  for each row execute function fn_auditoria();

-- Coordenação (série ou área)
create or replace function eh_coordenacao()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios where id = usuario_corrente()
                 and perfil in ('coordenador_serie', 'coordenador_area'))
      or exists (select 1 from coord_series where usuario_id = usuario_corrente())
      or exists (select 1 from coord_areas  where usuario_id = usuario_corrente());
$$;

-- Coordenação passa a LER responsáveis e dados do aluno (gravação continua Secretaria/admin)
drop policy if exists responsaveis_coord_select on responsaveis;
create policy responsaveis_coord_select on responsaveis for select to authenticated using (eh_coordenacao());
drop policy if exists alunos_dados_coord_select on alunos_dados;
create policy alunos_dados_coord_select on alunos_dados for select to authenticated using (eh_coordenacao());

-- CPF e nascimento do aluno não ficam mais legíveis para qualquer usuário logado
revoke select on alunos from authenticated;
grant select (id, nome, ra, created_at, foto_path, foto_em) on alunos to authenticated;

-- Quem pode abrir a ficha/boletim de um aluno
create or replace function pode_ver_aluno(p_aluno_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select eh_admin() or eh_secretaria() or eh_coordenacao()
      or exists (select 1 from matriculas m
                 join diarios d on d.turma_id = m.turma_id and d.ano_letivo = m.ano_letivo
                 join atribuicoes at on at.diario_id = d.id and at.usuario_id = usuario_corrente()
                 where m.aluno_id = p_aluno_id);
$$;

create or replace function aluno_ficha(p_aluno_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_contatos boolean := eh_admin() or eh_secretaria() or eh_coordenacao();
  v_editar   boolean := (eh_admin() or eh_secretaria()) and not em_ver_como();
begin
  if not pode_ver_aluno(p_aluno_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver este aluno');
  end if;
  return jsonb_build_object(
    'ok', true,
    'permissoes', jsonb_build_object('contatos', v_contatos, 'editar', v_editar),
    'aluno', (select jsonb_build_object(
                'id', a.id, 'nome', a.nome, 'ra', a.ra, 'foto_path', a.foto_path, 'foto_em', a.foto_em,
                'cpf', case when v_contatos then a.cpf end,
                'nascimento', case when v_contatos then a.nascimento end,
                'nome_social', dd.nome_social, 'sexo', case when v_contatos then dd.sexo end)
              from alunos a left join alunos_dados dd on dd.aluno_id = a.id where a.id = p_aluno_id),
    'matriculas', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', m.id, 'ano', m.ano_letivo, 'situacao', m.situacao, 'numero', m.numero,
                      'serie', s.nome, 'turma', t.nome,
                      'turmas_na_serie', (select count(*) from turmas t2 where t2.serie_id = t.serie_id
                                            and t2.ano_letivo = t.ano_letivo and t2.ativa))
                    order by m.ano_letivo desc, (m.situacao = 'ativo') desc, m.id desc), '[]'::jsonb)
                   from matriculas m join turmas t on t.id = m.turma_id join series s on s.id = t.serie_id
                   where m.aluno_id = p_aluno_id),
    'responsaveis', case when v_contatos then (
                   select coalesce(jsonb_agg(jsonb_build_object(
                      'papel', r.papel, 'nome', r.nome, 'parentesco', r.parentesco, 'email', r.email,
                      'telefone', r.telefone, 'telefone2', r.telefone2,
                      'cep', r.cep, 'logradouro', r.logradouro, 'numero', r.numero, 'complemento', r.complemento,
                      'bairro', r.bairro, 'cidade', r.cidade, 'uf', r.uf,
                      'endereco_do_aluno', r.endereco_do_aluno,
                      'financeiro', r.responsavel_financeiro, 'pedagogico', r.responsavel_pedagogico,
                      'atualizado_em', r.atualizado_em, 'origem', r.origem)
                    order by case r.papel when 'pai' then 1 when 'mae' then 2 else 3 end), '[]'::jsonb)
                   from responsaveis r where r.aluno_id = p_aluno_id and r.papel is not null) end
  );
end;
$$;

create or replace function aluno_ficha_salvar(p_aluno_id bigint, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_a     jsonb := coalesce(p->'aluno', '{}'::jsonb);
  r       jsonb;
  v_papel text;
  v_nome  text;
  v_end   int := 0;
  v_cpf   text;
  v_eu    uuid := usuario_corrente();
begin
  if not (eh_admin() or eh_secretaria()) then
    return jsonb_build_object('ok', false, 'erro', 'Só a Secretaria e o Administrador alteram o cadastro');
  end if;
  if not exists (select 1 from alunos where id = p_aluno_id) then
    return jsonb_build_object('ok', false, 'erro', 'Aluno não encontrado');
  end if;

  -- Aluno
  if nullif(trim(v_a->>'nome'), '') is null then
    return jsonb_build_object('ok', false, 'erro', 'O nome do aluno é obrigatório');
  end if;
  v_cpf := nullif(regexp_replace(coalesce(v_a->>'cpf', ''), '\D', '', 'g'), '');
  if v_cpf is not null and length(v_cpf) <> 11 then
    return jsonb_build_object('ok', false, 'erro', 'CPF do aluno deve ter 11 dígitos');
  end if;
  if v_cpf is not null and exists (select 1 from alunos where cpf = v_cpf and id <> p_aluno_id) then
    return jsonb_build_object('ok', false, 'erro', 'Já existe outro aluno com este CPF');
  end if;
  if nullif(trim(v_a->>'ra'), '') is not null
     and exists (select 1 from alunos where ra = trim(v_a->>'ra') and id <> p_aluno_id) then
    return jsonb_build_object('ok', false, 'erro', 'Já existe outro aluno com este RA');
  end if;
  update alunos set nome = trim(v_a->>'nome'), ra = nullif(trim(v_a->>'ra'), ''), cpf = v_cpf,
                    nascimento = nullif(v_a->>'nascimento', '')::date
  where id = p_aluno_id;
  insert into alunos_dados (aluno_id, nome_social, sexo)
  values (p_aluno_id, nullif(trim(v_a->>'nome_social'), ''), nullif(v_a->>'sexo', ''))
  on conflict (aluno_id) do update set nome_social = excluded.nome_social, sexo = excluded.sexo, updated_at = now();

  select count(*) into v_end from jsonb_array_elements(coalesce(p->'responsaveis', '[]'::jsonb)) x
  where coalesce((x->>'endereco_do_aluno')::boolean, false) and nullif(trim(x->>'nome'), '') is not null;
  if v_end > 1 then
    return jsonb_build_object('ok', false, 'erro', 'Marque "endereço do aluno" em apenas um responsável');
  end if;

  -- Responsáveis (pai, mae, outro)
  for r in select * from jsonb_array_elements(coalesce(p->'responsaveis', '[]'::jsonb)) loop
    v_papel := r->>'papel';
    if v_papel not in ('pai', 'mae', 'outro') then continue; end if;
    v_nome := nullif(trim(r->>'nome'), '');
    if v_nome is null then
      if concat(r->>'email', r->>'telefone', r->>'telefone2', r->>'cep', r->>'logradouro') <> '' then
        return jsonb_build_object('ok', false, 'erro',
          format('Informe o nome do(a) %s ou apague os outros campos', case v_papel when 'pai' then 'pai' when 'mae' then 'mãe' else 'outro responsável' end));
      end if;
      delete from responsaveis where aluno_id = p_aluno_id and papel = v_papel;
      continue;
    end if;
    if nullif(r->>'uf', '') is not null and length(trim(r->>'uf')) <> 2 then
      return jsonb_build_object('ok', false, 'erro', 'UF deve ter 2 letras');
    end if;

    update responsaveis set
      nome = v_nome,
      parentesco = case v_papel when 'pai' then 'Pai' when 'mae' then 'Mãe' else coalesce(nullif(trim(r->>'parentesco'), ''), 'Outro') end,
      email = nullif(lower(trim(r->>'email')), ''),
      telefone = nullif(trim(r->>'telefone'), ''), telefone2 = nullif(trim(r->>'telefone2'), ''),
      cep = nullif(regexp_replace(coalesce(r->>'cep', ''), '\D', '', 'g'), ''),
      logradouro = nullif(trim(r->>'logradouro'), ''), numero = nullif(trim(r->>'numero'), ''),
      complemento = nullif(trim(r->>'complemento'), ''), bairro = nullif(trim(r->>'bairro'), ''),
      cidade = nullif(trim(r->>'cidade'), ''), uf = nullif(upper(trim(r->>'uf')), ''),
      endereco_do_aluno = false,
      responsavel_financeiro = coalesce((r->>'financeiro')::boolean, false),
      responsavel_pedagogico = coalesce((r->>'pedagogico')::boolean, false),
      origem = 'secretaria', atualizado_em = now(), atualizado_por = v_eu
    where aluno_id = p_aluno_id and papel = v_papel;
    if not found then
      insert into responsaveis (aluno_id, papel, nome, parentesco, email, telefone, telefone2, cep, logradouro, numero,
                                complemento, bairro, cidade, uf, responsavel_financeiro, responsavel_pedagogico,
                                ordem, origem, atualizado_por)
      values (p_aluno_id, v_papel, v_nome,
              case v_papel when 'pai' then 'Pai' when 'mae' then 'Mãe' else coalesce(nullif(trim(r->>'parentesco'), ''), 'Outro') end,
              nullif(lower(trim(r->>'email')), ''), nullif(trim(r->>'telefone'), ''), nullif(trim(r->>'telefone2'), ''),
              nullif(regexp_replace(coalesce(r->>'cep', ''), '\D', '', 'g'), ''),
              nullif(trim(r->>'logradouro'), ''), nullif(trim(r->>'numero'), ''), nullif(trim(r->>'complemento'), ''),
              nullif(trim(r->>'bairro'), ''), nullif(trim(r->>'cidade'), ''), nullif(upper(trim(r->>'uf')), ''),
              coalesce((r->>'financeiro')::boolean, false), coalesce((r->>'pedagogico')::boolean, false),
              case v_papel when 'pai' then 1 when 'mae' then 2 else 3 end, 'secretaria', v_eu);
    end if;
  end loop;

  -- aplica a marcação de endereço do aluno (depois de zerar todas)
  for r in select * from jsonb_array_elements(coalesce(p->'responsaveis', '[]'::jsonb)) loop
    if coalesce((r->>'endereco_do_aluno')::boolean, false) and nullif(trim(r->>'nome'), '') is not null then
      update responsaveis set endereco_do_aluno = true where aluno_id = p_aluno_id and papel = r->>'papel';
    end if;
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function aluno_foto_definir(p_aluno_id bigint, p_path text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not (eh_admin() or eh_secretaria()) then
    return jsonb_build_object('ok', false, 'erro', 'Só a Secretaria e o Administrador alteram a foto');
  end if;
  update alunos set foto_path = nullif(p_path, ''), foto_em = case when nullif(p_path, '') is null then null else now() end
  where id = p_aluno_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Foto: bucket privado; toda a equipe logada vê, só Secretaria/admin grava
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('fotos-alunos', 'fotos-alunos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = false, file_size_limit = 2097152,
                                   allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

    execute 'drop policy if exists "fotos_alunos_ler" on storage.objects';
    execute 'drop policy if exists "fotos_alunos_inserir" on storage.objects';
    execute 'drop policy if exists "fotos_alunos_alterar" on storage.objects';
    execute 'drop policy if exists "fotos_alunos_apagar" on storage.objects';
    execute $p$create policy "fotos_alunos_ler" on storage.objects for select to authenticated
             using (bucket_id = 'fotos-alunos' and public.usuario_real() is not null)$p$;
    execute $p$create policy "fotos_alunos_inserir" on storage.objects for insert to authenticated
             with check (bucket_id = 'fotos-alunos' and (public.eh_admin() or public.eh_secretaria()) and not public.em_ver_como())$p$;
    execute $p$create policy "fotos_alunos_alterar" on storage.objects for update to authenticated
             using (bucket_id = 'fotos-alunos' and (public.eh_admin() or public.eh_secretaria()) and not public.em_ver_como())$p$;
    execute $p$create policy "fotos_alunos_apagar" on storage.objects for delete to authenticated
             using (bucket_id = 'fotos-alunos' and (public.eh_admin() or public.eh_secretaria()) and not public.em_ver_como())$p$;
  end if;
end $$;

-- ------------------------------------------------------------
-- 3. Boletins
-- ------------------------------------------------------------
-- Boletim de uma matrícula: Secretaria/coordenação/admin veem todas as matérias;
-- professor vê só as matérias que leciona naquela turma.
create or replace function boletim_matricula(p_matricula_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_m      record;
  v_tudo   boolean := eh_admin() or eh_secretaria() or eh_coordenacao();
begin
  select m.id, m.aluno_id, m.turma_id, m.ano_letivo, m.numero, m.situacao, a.nome, a.foto_path,
         s.nome as serie, t.nome as turma,
         (select count(*) from turmas t2 where t2.serie_id = t.serie_id and t2.ano_letivo = t.ano_letivo and t2.ativa) as qtd
    into v_m
  from matriculas m join alunos a on a.id = m.aluno_id
  join turmas t on t.id = m.turma_id join series s on s.id = t.serie_id
  where m.id = p_matricula_id;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Matrícula não encontrada'); end if;

  if not v_tudo and not exists (select 1 from diarios d where d.turma_id = v_m.turma_id
                                and d.ano_letivo = v_m.ano_letivo and eh_professor_do(d.id)) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver o boletim deste aluno');
  end if;

  return jsonb_build_object(
    'ok', true,
    'analise', v_tudo,
    'aluno', jsonb_build_object('aluno_id', v_m.aluno_id, 'matricula_id', v_m.id, 'nome', v_m.nome,
                                'numero', v_m.numero, 'situacao', v_m.situacao, 'foto_path', v_m.foto_path,
                                'serie', v_m.serie, 'turma', v_m.turma, 'turmas_na_serie', v_m.qtd, 'ano', v_m.ano_letivo),
    'materias', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'diario_id', d.id, 'materia', mt.nome, 'area', ar.nome,
               'peso_bimestral', d.peso_bimestral, 'peso_continuas', d.peso_continuas,
               'bimestres', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'bimestre', c.bimestre, 'prova', c.nota_bimestral, 'continuas', c.nota_continuas,
                                 'recuperacao', c.nota_recuperacao, 'calculada', c.media_calculada,
                                 'apos_recuperacao', c.apos_recuperacao, 'conselho', c.conselho,
                                 'acrescimo', c.acrescimo, 'bonus', c.bonus, 'final', c.media_final, 'origem', c.origem)
                               order by c.bimestre), '[]'::jsonb)
                             from calc_bimestre(d.id, null) c where c.matricula_id = v_m.id),
               'anual', (select round(avg(c.media_final), 2) from calc_bimestre(d.id, null) c
                         where c.matricula_id = v_m.id),
               'bimestres_com_nota', (select count(c.media_final) from calc_bimestre(d.id, null) c
                                      where c.matricula_id = v_m.id))
             order by ar.ordem, mt.ordem), '[]'::jsonb)
      from diarios d join materias mt on mt.id = d.materia_id join areas ar on ar.id = mt.area_id
      where d.turma_id = v_m.turma_id and d.ano_letivo = v_m.ano_letivo
        and (v_tudo or eh_professor_do(d.id)))
  );
end;
$$;

-- Mapa/boletim da turma com os 4 bimestres e a média anual de cada matéria
create or replace function mapa_turma_todos(p_turma_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not pode_ver_turma(p_turma_id) then
    return jsonb_build_object('ok', false, 'erro', 'Sem permissão para ver o mapa desta turma');
  end if;
  return (select mapa_turma(p_turma_id, 1) - 'valores') || jsonb_build_object(
    'valores', (select coalesce(jsonb_agg(jsonb_build_array(v.diario_id, v.matricula_id, v.b1, v.b2, v.b3, v.b4, v.anual)), '[]'::jsonb)
                from (select d.id as diario_id, c.matricula_id,
                             max(c.media_final) filter (where c.bimestre = 1) as b1,
                             max(c.media_final) filter (where c.bimestre = 2) as b2,
                             max(c.media_final) filter (where c.bimestre = 3) as b3,
                             max(c.media_final) filter (where c.bimestre = 4) as b4,
                             round(avg(c.media_final), 2) as anual
                      from diarios d join turmas t on t.id = d.turma_id
                      cross join lateral calc_bimestre(d.id, null) c
                      where d.turma_id = p_turma_id and d.ano_letivo = t.ano_letivo
                      group by d.id, c.matricula_id) v
                where coalesce(v.b1, v.b2, v.b3, v.b4) is not null));
end;
$$;

-- ------------------------------------------------------------
-- Permissões
-- ------------------------------------------------------------
revoke execute on function aluno_ficha(bigint) from public, anon;
revoke execute on function aluno_ficha_salvar(bigint, jsonb) from public, anon;
revoke execute on function aluno_foto_definir(bigint, text) from public, anon;
revoke execute on function boletim_matricula(bigint) from public, anon;
revoke execute on function mapa_turma_todos(bigint) from public, anon;
grant execute on function aluno_ficha(bigint) to authenticated;
grant execute on function aluno_ficha_salvar(bigint, jsonb) to authenticated;
grant execute on function aluno_foto_definir(bigint, text) to authenticated;
grant execute on function boletim_matricula(bigint) to authenticated;
grant execute on function mapa_turma_todos(bigint) to authenticated;
grant execute on function eh_coordenacao() to authenticated;
grant execute on function pode_ver_aluno(bigint) to authenticated;
