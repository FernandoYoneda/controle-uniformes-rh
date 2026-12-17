# CASABELLA - Arquitetura da Plataforma

## 1. Objetivo

Este documento descreve a arquitetura técnica da plataforma
Controle de Uniformes RH da CASABELLA, incluindo tecnologias,
componentes, comunicação, armazenamento e infraestrutura.

## 2. Arquitetura geral

A plataforma utiliza uma arquitetura web em camadas,
com separação entre interface, regras de negócio e banco de dados.

    Usuario - RH ou Administrador
                |
                | HTTPS - Porta 443
                |
           IIS / ARR
                |
                | HTTP local - Porta 3101
                |
          Frontend Next.js
                |
                | HTTP local - Porta 3102
                |
          Backend NestJS
                |
                | Prisma ORM
                |
          PostgreSQL - Porta 5436

Somente o IIS deve disponibilizar a aplicação para a rede.
Os demais componentes utilizam endereços locais.

## 3. Frontend

### Tecnologias

- Next.js 16.4.6
- React
- TypeScript
- Tailwind CSS

### Responsabilidades

- Interface gráfica.
- Autenticação e gerenciamento de sessão.
- Dashboard operacional e financeiro.
- Formulários e cadastros.
- Consulta de estoque.
- Entrega e devolução de uniformes.
- Relatórios e comprovantes.
- Comunicação com a API do backend.

### Configuração

- Diretório: frontend/
- Endereço: 127.0.0.1
- Porta: 3101
- Ambiente: production
- Inicialização: scripts/start-frontend.ps1
- Log: logs/frontend.log

O frontend aguarda a disponibilidade do backend
antes de iniciar sua execução.

## 4. Backend

### Tecnologias

- Node.js
- NestJS
- TypeScript
- Prisma ORM
- JWT
- class-validator
- class-transformer

### Responsabilidades

- Regras de negócio.
- Autenticação e autorização.
- Validação das requisições.
- Gerenciamento de produtos.
- Controle de estoque.
- Cadastro de colaboradores e lojas.
- Compras e movimentações.
- Entrega e devolução de uniformes.
- Transferências de colaboradores.
- Relatórios financeiros.
- Geração de comprovantes.
- Comunicação com o banco de dados.

### Configuração

- Diretório: backend/
- Endereço: 127.0.0.1
- Porta: 3102
- Ambiente: production
- Executável: backend/dist/src/main.js
- Inicialização: scripts/start-backend.ps1
- Log: logs/backend.log

O backend aguarda a disponibilidade do PostgreSQL
antes de iniciar sua execução.

## 5. Banco de dados

### Tecnologia

PostgreSQL 16, executado em container Docker.

### Configuração

| Propriedade | Valor |
|---|---|
| Container | controle-uniformes-postgres |
| Imagem | postgres:16-alpine |
| Banco de dados | controle\_uniformes |
| Endereço publicado | 127.0.0.1 |
| Porta no Windows | 5436 |
| Porta no container | 5432 |
| Política de reinicialização | unless-stopped |
| Persistência | Volume Docker |
| ORM | Prisma |

As credenciais de acesso são mantidas em arquivos
de configuração local, fora do versionamento.

Os dados persistem no volume Docker mesmo após
a reinicialização normal do container.

A remoção do volume pode ocasionar perda definitiva
dos dados caso não exista um backup válido.

## 6. Infraestrutura Windows

A hospedagem atual utiliza um computador Windows
com os seguintes componentes:

- Docker Desktop.
- Docker Compose.
- Internet Information Services (IIS).
- IIS URL Rewrite.
- Application Request Routing (ARR).
- PowerShell.
- Agendador de Tarefas do Windows.
- Git.

A infraestrutura atual é destinada à hospedagem interna.

A adoção de um servidor definitivo permanece pendente.

## 7. IIS e proxy reverso

### Configuração atual

| Propriedade | Valor |
|---|---|
| Site IIS | CASABELLA-Uniformes |
| Endereço IP | 192.168.1.157 |
| Protocolo | HTTPS |
| Porta | 443 |
| Diretório | C:\\inetpub\\casabella-uniformes |
| Destino do proxy | http://127.0.0.1:3101 |
| Regra | CASABELLA-NextJS-Proxy |

O IIS recebe as conexões HTTPS e encaminha
as requisições para o frontend.

O ARR está habilitado e configurado para preservar
o cabeçalho Host das requisições.

O acesso por outros computadores depende das regras
de firewall, da conectividade e da confiança no certificado.

## 8. Mapeamento de portas

| Serviço | Endereço | Porta | Exposição |
|---|---|---|---|
| IIS | 192.168.1.157 | 443 | Rede local |
| Next.js | 127.0.0.1 | 3101 | Local |
| NestJS | 127.0.0.1 | 3102 | Local |
| PostgreSQL | 127.0.0.1 | 5436 | Local |

O acesso remoto pela porta 443 ainda precisa ser
validado em outro computador da rede corporativa.

## 9. Inicialização dos componentes

Sequência lógica de inicialização:

    Login no Windows
           |
    Docker Desktop
           |
    PostgreSQL disponivel
           |
    Backend NestJS
           |
    Frontend Next.js
           |
    Aplicacao disponivel via IIS

O IIS possui sua própria inicialização pelo Windows.

### Tarefas agendadas

- CASABELLA - Docker Desktop
- CASABELLA - Backend
- CASABELLA - Frontend

As tarefas utilizam gatilhos de login do usuário Windows.

### Controle de dependências

Backend:

- 120 tentativas de conexão.
- Intervalo de 5 segundos.
- Verificação da condição healthy do PostgreSQL.

Frontend:

- 180 tentativas de conexão.
- Intervalo de 5 segundos.
- Verificação da resposta HTTP do backend.

Os tempos totais de espera também incluem a duração
das verificações realizadas pelos scripts.

## 10. Estrutura do repositório

    controle-uniformes-rh/
    |-- backend/
    |   |-- prisma/
    |   |-- scripts/
    |   |-- src/
    |   |-- package.json
    |
    |-- frontend/
    |   |-- public/
    |   |-- src/
    |   |-- package.json
    |
    |-- scripts/
    |   |-- start-backend.ps1
    |   |-- start-frontend.ps1
    |   |-- restart-casabella.ps1
    |
    |-- docs/
    |-- backups/
    |-- logs/
    |-- docker-compose.yml
    |-- README.md
    |-- .gitignore

Arquivos de ambiente, logs, backups, dependências
e artefatos de compilação não devem ser versionados.

## 11. Segurança da arquitetura

- Comunicação externa por HTTPS.
- Serviços internos restritos ao localhost.
- Autenticação por JWT.
- Controle de permissões por perfil.
- Senhas armazenadas utilizando hash.
- Validação de dados no backend.
- Cookies de autenticação protegidos.
- Validação da origem das requisições.
- Credenciais fora do Git.
- Histórico de alterações pelo versionamento.

## 12. Disponibilidade

A plataforma foi validada em funcionamento após
a reinicialização do Windows e login do usuário.

Também foi validado o procedimento de reinicialização
isolada do backend e frontend, sem reiniciar o computador.

O teste realizado em 17/12/2026 apresentou tempo
total de reinicialização dos serviços de 60 segundos.

Esse tempo representa o resultado do teste realizado,
não uma garantia de disponibilidade ou desempenho.

## 13. Limitações atuais

- Dependência do login do usuário Windows.
- Endereço IP atribuído por DHCP.
- Reserva de IP ainda pendente.
- Certificado HTTPS autoassinado.
- Acesso remoto ainda não validado.
- Ausência de servidor redundante.
- Backups armazenados no mesmo computador.
- Necessidade de monitoramento dos serviços.
- Necessidade de política de retenção dos logs.
- Ausência de garantia de funcionamento sem login.

## 14. Evolução planejada

- Implantação em servidor definitivo.
- Endereço IP reservado ou DNS interno.
- Certificado emitido por autoridade confiável.
- Backup em armazenamento independente.
- Monitoramento automatizado dos serviços.
- Rotação e retenção de logs.
- Avaliação da capacidade do servidor.
- Validação de acesso pelos computadores do RH.

## 15. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH
- Documento: Arquitetura técnica
- Versão: 1.0
- Data: 17/12/2026
- Responsável: Departamento de TI
