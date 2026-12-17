# CASABELLA - Controle de Uniformes RH

## 1. Sobre o projeto

Plataforma interna desenvolvida para centralizar e automatizar
o gerenciamento de uniformes dos colaboradores da CASABELLA.

O sistema proporciona controle operacional, financeiro e
rastreabilidade das movimentações realizadas pelo RH.

## 2. Funcionalidades

- Dashboard operacional e financeiro.
- Cadastro de produtos e numerações.
- Controle de estoque de uniformes novos e usados.
- Registro de compras e entradas de estoque.
- Cadastro de colaboradores e lojas.
- Importação de cadastros por Excel.
- Entrega e devolução de uniformes.
- Controle de descartes.
- Histórico de transferências de colaboradores.
- Geração de comprovantes em PDF.
- Exportação de relatórios em Excel.
- Gerenciamento de usuários e permissões.
- Histórico de movimentações.

## 3. Tecnologias utilizadas

### Backend

- Node.js
- NestJS
- TypeScript
- Prisma ORM
- PostgreSQL
- JWT

### Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS

### Infraestrutura

- Windows
- Docker Desktop
- Docker Compose
- IIS
- URL Rewrite
- Application Request Routing (ARR)
- HTTPS
- PowerShell
- Agendador de Tarefas do Windows
- Git e GitHub

## 4. Arquitetura

    Computadores da rede
            |
         HTTPS
            |
           IIS
            |
       Next.js
            |
        NestJS
            |
       PostgreSQL

## 5. Portas dos serviços

| Serviço | Endereço | Porta |
|---|---|---|
| IIS HTTPS | 192.168.1.157 | 443 |
| Frontend | 127.0.0.1 | 3101 |
| Backend | 127.0.0.1 | 3102 |
| PostgreSQL | 127.0.0.1 | 5436 |

O frontend, backend e PostgreSQL estão restritos ao
acesso local no computador de hospedagem.

## 6. Acesso à plataforma

Endereço interno atual:

https://192.168.1.157

O acesso depende da conectividade com a rede corporativa,
da confiança no certificado HTTPS e das permissões do usuário.

## 7. Inicialização automática

A plataforma utiliza o Agendador de Tarefas do Windows.

Tarefas configuradas:

- CASABELLA - Docker Desktop
- CASABELLA - Backend
- CASABELLA - Frontend

O backend aguarda a disponibilidade do PostgreSQL.
O frontend aguarda a disponibilidade do backend.

A inicialização automática depende atualmente do login
do usuário responsável no Windows.

## 8. Reinicialização da aplicação

Para reiniciar o backend e frontend, execute na raiz do projeto:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\\scripts\\restart-casabella.ps1"
```

O script identifica processos residuais, libera as portas,
reinicia os serviços e verifica sua disponibilidade.

O procedimento não reinicia o Docker, PostgreSQL ou IIS.

## 9. Backup e recuperação

A plataforma possui duas rotinas de backup do PostgreSQL.

- Backup diário programado para as 02:00.
- Backup diário programado para as 18:00.
- Retenção de 30 dias.
- Registro de operações.
- Verificação dos arquivos gerados.
- Procedimento de restauração testado.

As execuções manuais das tarefas foram validadas.

A continuidade das execuções nos horários programados
depende da disponibilidade do ambiente.

## 10. Segurança

- Comunicação HTTPS.
- Autenticação JWT.
- Controle de usuários e permissões.
- Validação de dados no backend.
- Restrição das portas internas.
- Senhas armazenadas utilizando hash.
- Credenciais mantidas fora do versionamento.
- Controle de versões pelo Git.

## 11. Documentação técnica

- \[Arquitetura](docs/ARQUITETURA.md)
- \[Implantação](docs/IMPLANTACAO.md)
- \[Manutenção](docs/MANUTENCAO.md)
- \[Backup e restauração](docs/BACKUP-RESTAURACAO.md)
- \[Segurança](docs/SEGURANCA.md)
- \[Migração](docs/MIGRACAO.md)

## 12. Versionamento

Repositório:

https://github.com/FernandoYoneda/controle-uniformes-rh

Branch principal: main

## 13. Situação da implantação

Última atualização: 17/12/2026.

### Etapas validadas

- Compilação do backend e frontend.
- Funcionamento local em modo de produção.
- Configuração do IIS e HTTPS.
- Inicialização automática após login no Windows.
- Reinicialização controlada dos serviços.
- Restrição das portas internas.
- Backup e teste de restauração.
- Autenticação e funcionamento do dashboard.

### Etapas pendentes

- Validação do acesso em outro computador.
- Distribuição segura do certificado HTTPS.
- Reserva do endereço IP na rede.
- Backup em armazenamento independente.
- Monitoramento das execuções automáticas de backup.
- Política de retenção dos logs.
- Preparação dos dados definitivos para utilização pelo RH.
- Avaliação de servidor definitivo.

## 14. Responsabilidade

Plataforma de uso interno da CASABELLA.

Desenvolvimento e manutenção: Departamento de TI.
