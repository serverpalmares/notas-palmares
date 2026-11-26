# Notas Palmares v0.2

Sistema de gestão de notas do **Colégio Palmares** — lançamento, cálculo, acompanhamento e consulta de notas escolares.

🌐 **Produção:** https://serverpalmares.github.io/notas-palmares/

## Visão geral

O Notas Palmares é uma aplicação web (SPA) construída para substituir as planilhas de notas do colégio por um sistema centralizado, com controle de acesso por perfil, cálculo automático de médias e auditoria de alterações.

### Módulos

| Módulo | Descrição | Status |
|--------|-----------|--------|
| **Core — Notas** | Lançamento de notas, avaliações, pacotes, cálculo de médias | ✅ Implementado |
| **Secretaria** | Cadastro de alunos, turmas, grade curricular, calendário | ✅ Implementado |
| **Diário de Classe** | Chamada/frequência, registro de aulas | ✅ Implementado |
| **Portal do Aluno** | Boletim, consulta de notas por CPF | ✅ Implementado |

### Perfis de acesso

- **Administrador** — acesso total, gestão de usuários, configuração do sistema
- **Professor** — lançamento de notas e chamada nos seus diários
- **Coordenador de Série** — acompanhamento e ajustes nas séries sob sua coordenação
- **Coordenador de Área** — acompanhamento e ajustes nas matérias da sua área
- **Secretaria** — cadastro de alunos, turmas, grade curricular e calendário
- **Aluno** — consulta do próprio boletim (login por CPF)

## Stack técnica

| Camada | Tecnologia |
|--------|-----------|
| **Frontend** | React 19 + Vite 8 + Tailwind CSS 4 |
| **Backend** | Supabase (PostgreSQL + Auth + RLS) |
| **Autenticação** | Google OAuth (staff, domínio `@colegiopalmares.com.br`) · CPF + nascimento (alunos) |
| **Hospedagem** | GitHub Pages (deploy automático via GitHub Actions) |
| **Identidade visual** | Manual de marca do colégio · Fonte Poppins · Paleta institucional |

### Paleta de cores

| Cor | Hex | Uso |
|-----|-----|-----|
| Off-White | `#F2F2F2` | Fundo principal |
| Verde Escuro | `#016552` | Cor primária, cabeçalho, botões |
| Verde Claro | `#00C47D` | Destaques, badges positivos |
| Amarelo | `#E6FFBF` | Fundo de avisos suaves |
| Azul Claro | `#D1E3FF` | Fundo de informação |
| Azul Escuro | `#004D93` | Links, elementos informativos |
| Laranja Claro | `#FFC27D` | Avisos |
| Laranja Escuro | `#FF714C` | Alertas |

## Estrutura do projeto

```
notas-palmares/
├── app/                          # Frontend React
│   ├── src/
│   │   ├── components/           # Componentes reutilizáveis (Layout, Sidebar, etc.)
│   │   ├── contexts/             # AuthContext (autenticação)
│   │   ├── lib/                  # Supabase client, API helpers
│   │   ├── pages/                # 16 páginas da aplicação
│   │   ├── App.jsx               # Rotas e guards de perfil
│   │   └── main.jsx              # Entry point
│   ├── public/
│   │   ├── assets/               # Logo, ícones, favicons
│   │   └── 404.html              # SPA routing fix para GitHub Pages
│   ├── index.html
│   └── vite.config.js
├── supabase/
│   └── migrations/               # 11 arquivos SQL (esquema + seed)
│       ├── 0100_schema.sql       # Tabelas core (notas, avaliações, diários)
│       ├── 0200_secretaria.sql   # Tabelas da secretaria
│       ├── 0300_diario_classe.sql# Chamada e aulas
│       ├── 0400_portal_aluno.sql # Portal do aluno
│       ├── 0500_seguranca.sql    # RLS, funções de permissão
│       ├── 0600_calculo.sql      # calc_medias(), calc_medias_anuais()
│       ├── 0700_funcoes.sql      # API functions (painel, diário, mapa)
│       ├── 0800_seguranca_reforcos.sql  # Reforços de segurança
│       ├── 0900_importacao.sql   # Funções de importação
│       ├── 1000_permissoes_api.sql      # Grants
│       └── 1100_estrutura_2026.sql      # Seed data 2026
├── apps-script/                  # Google Apps Script (sincronização)
└── .github/
    └── workflows/
        └── deploy.yml            # CI/CD — build + deploy para GitHub Pages
```

## Regras de cálculo de notas

1. **Escala:** 0–100, média mínima para aprovação: 50
2. **Três blocos por bimestre:** Bimestral (até 4 avaliações), Contínuas (até 50), Recuperação (até 4)
3. **Pacotes:** cada avaliação pertence a um pacote (B1–B4, C1–C6, R1–R4) com peso e porcentagem
4. **Média bimestral:** `Bimestral × pesoBim + Contínuas × pesoCont`
5. **Pesos por segmento:**
   - 1º–3º ano: 0% Bimestral / 100% Contínuas
   - 4º–5º ano (LP, Mat, CN, CH, Inglês): 30% / 70%
   - Fund II: 35% / 65%
   - Ensino Médio: 40% / 60%
   - Sempre 0/100: Ed. Física, Artes, Música, Tecnologia, Sociologia (Fund II), Business Lab
6. **Recuperação:** só se média < 50; resultado = max(média, rec), limitado a 50
7. **Conselho:** substitui o resultado
8. **Acréscimo** (0,1–0,9, pelo professor) + **Bônus** (até 10 pontos, pela coordenação)
9. **Média anual:** média simples dos 4 bimestres

## Banco de dados

- **Supabase** projeto `notas-palmares` na região `sa-east-1` (São Paulo)
- **RLS** (Row Level Security) habilitado em todas as tabelas
- **Autenticação** via `usuario_corrente()` que faz match por e-mail do JWT
- **Auditoria** append-only para alterações em notas, ajustes e avaliações
- **Controle de concorrência** otimista (verifica se nota mudou desde a abertura)

### Principais funções do banco

| Função | Descrição |
|--------|-----------|
| `painel()` | Dashboard com contagens e resumo por série |
| `listar_diarios()` | Lista diários do professor logado |
| `carregar_diario()` | Carrega diário com avaliações e notas |
| `mapa_turma()` | Mapa de notas da turma por matéria |
| `meu_perfil()` | Dados do aluno logado (portal) |
| `calc_medias()` | Calcula médias bimestrais |
| `calc_medias_anuais()` | Calcula médias anuais |
| `usuario_corrente()` | Identifica o usuário pelo e-mail do JWT |
| `eh_admin()` | Verifica se o usuário é administrador |

## Desenvolvimento local

### Pré-requisitos

- Node.js 18+
- npm

### Setup

```bash
# Clonar o repositório
git clone https://github.com/serverpalmares/notas-palmares.git
cd notas-palmares/app

# Instalar dependências
npm install

# Configurar variáveis de ambiente
cp .env.example .env
# Editar .env com as credenciais do Supabase

# Iniciar em modo dev
npm run dev
```

### Variáveis de ambiente

```env
VITE_SUPABASE_URL=https://<projeto>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

## Deploy

O deploy é automático via GitHub Actions. A cada push na branch `main`:

1. Instala dependências (`npm ci`)
2. Faz o build (`npm run build`)
3. Publica no GitHub Pages via `actions/deploy-pages@v4`

O SPA routing é resolvido pelo `404.html` que redireciona para o `index.html` preservando a rota.

## Próximas versões

| Versão | Escopo |
|--------|--------|
| **v0.3** | Secretaria como fonte única de alunos; cadastro completo; cópia para Base Escolar |
| **v0.4** | Diário de classe: calendário letivo, chamada, registro de aulas |
| **v0.5** | Boletim e portal do aluno (notas + faltas) |

### Decisões pendentes

- Regra da recuperação final (anual)
- Regras da 3ª série nos 3º e 4º bimestres
- Falta justificada (quem registra, se conta)
- Professor substituto

## Conta e infraestrutura

- **GitHub:** `serverpalmares` (repositório público)
- **Supabase:** Plano Free (upgrade para Pro planejado)
- **Google Cloud:** Projeto "Notas Palmares" (OAuth interno, domínio `colegiopalmaresdigital.com`)
- **v0.1 (teste):** https://jamysdias.github.io/notas-palmares/ (conta `jamysdias`, Supabase separado)

---

Colégio Palmares · São Paulo · 2026
