# CASABELLA - Manual de Manutenção

## 1. Objetivo

Documentar os procedimentos de manutenção preventiva,
corretiva e evolutiva da plataforma Controle de Uniformes
RH da CASABELLA.

Este documento reúne os procedimentos de atualização,
reinicialização, monitoramento e diagnóstico dos serviços.

## 2. Ambiente de hospedagem atual

| Componente | Configuração |
|---|---|
| Sistema operacional | Windows |
| Banco de dados | PostgreSQL 16 |
| Container | controle-uniformes-postgres |
| Backend | NestJS |
| Frontend | Next.js |
| Proxy reverso | IIS / ARR |
| Protocolo externo | HTTPS |
| Endereço atual | 192.168.1.157 |
| Porta HTTPS | 443 |
| Porta frontend | 3101 |
| Porta backend | 3102 |
| Porta PostgreSQL | 5436 |

## 3. Verificação diária

Recomenda-se verificar regularmente:

- Disponibilidade da plataforma.
- Funcionamento do Docker Desktop.
- Estado do PostgreSQL.
- Estado das tarefas agendadas.
- Disponibilidade do backend.
- Disponibilidade do frontend.
- Execução das rotinas de backup.
- Espaço disponível em disco.
- Registros de erros.
- Validade do certificado HTTPS.

## 4. Verificação das tarefas agendadas

Executar no PowerShell:

```powershell
Get-ScheduledTask -TaskName "CASABELLA\*" |
    Select-Object TaskName,State
```

Tarefas existentes:

- CASABELLA - Docker Desktop.
- CASABELLA - Backend.
- CASABELLA - Frontend.
- CASABELLA - Backup PostgreSQL.
- CASABELLA - Backup PostgreSQL Diario.

### Estados das tarefas

| Estado | Significado |
|---|---|
| Running | Tarefa em execução |
| Ready | Tarefa disponível para execução |
| Disabled | Tarefa desabilitada |
| Queued | Tarefa aguardando execução |

O backend e frontend devem permanecer em execução
enquanto a plataforma estiver disponível.

As tarefas de backup normalmente permanecem em Ready
fora dos períodos de execução.

O estado da tarefa do Docker, isoladamente, não garante
que o mecanismo Docker esteja disponível.

## 5. Verificação dos resultados das tarefas

```powershell
Get-ScheduledTask -TaskName "CASABELLA\*" |
    ForEach-Object {
        $info = $\_ | Get-ScheduledTaskInfo

        \[PSCustomObject]@{
            Tarefa = $\_.TaskName
            Estado = $\_.State
            UltimaExecucao = $info.LastRunTime
            ProximaExecucao = $info.NextRunTime
            Resultado = $info.LastTaskResult
        }
    } | Format-Table -AutoSize
```

### Códigos comuns

| Código | Significado |
|---|---|
| 0 | Execução concluída com sucesso |
| 1 | Falha retornada pelo script |
| 267009 | Tarefa em execução |
| 3221225786 | Processo interrompido |

A interpretação dos códigos deve considerar os logs
e o comportamento esperado de cada tarefa.

## 6. Verificação do Docker

```powershell
docker info
```

Listar os containers:

```powershell
docker ps
```

Verificar especificamente o banco da CASABELLA:

```powershell
docker inspect --format '{{.State.Health.Status}}' controle-uniformes-postgres
```

Resultado esperado:

    healthy

Não interromper todos os containers indiscriminadamente,
pois o computador pode hospedar outros sistemas internos.

## 7. Verificação das portas

```powershell
Get-NetTCPConnection `
    -LocalPort 3101,3102,5436 `
    -State Listen `
    -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,State,OwningProcess |
    Sort-Object LocalPort
```

Configuração esperada:

| Serviço | Endereço | Porta |
|---|---|---|
| Frontend | 127.0.0.1 | 3101 |
| Backend | 127.0.0.1 | 3102 |
| PostgreSQL | 127.0.0.1 | 5436 |

O frontend e backend devem possuir somente um processo
escutando em suas respectivas portas.

A presença de processos duplicados deve ser investigada.

## 8. Verificação do IIS

```powershell
Get-Service -Name W3SVC,WAS
```

Consultar a configuração dos sites:

```powershell
Import-Module WebAdministration

Get-Website |
    Select-Object Name,State,PhysicalPath
```

O site CASABELLA-Uniformes deve estar iniciado.

Preservar os demais sites existentes no IIS.

## 9. Verificação da disponibilidade HTTPS

No computador de hospedagem:

```powershell
Invoke-WebRequest `
    -Uri "https://192.168.1.157/login" `
    -UseBasicParsing |
    Select-Object StatusCode
```

Resultado esperado:

    StatusCode
    ----------
    200

Esse teste confirma a resposta da página de login,
mas não substitui os testes de autenticação e acesso
aos dados da plataforma.

Em outro computador da rede:

```powershell
Test-NetConnection `
    -ComputerName 192.168.1.157 `
    -Port 443
```

A conectividade remota somente será considerada
validada quando o teste for realizado em outra máquina.

## 10. Reinicialização segura da plataforma

O procedimento recomendado utiliza o script:

    scripts/restart-casabella.ps1

Executar na raiz do projeto:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\\scripts\\restart-casabella.ps1"
```

### Operações realizadas

1\. Identificação dos processos do frontend.
2\. Encerramento da tarefa do frontend.
3\. Encerramento de processos residuais identificados.
4\. Verificação da liberação da porta 3101.
5\. Identificação dos processos do backend.
6\. Encerramento da tarefa do backend.
7\. Encerramento de processos residuais identificados.
8\. Verificação da liberação da porta 3102.
9\. Inicialização do backend.
10\. Verificação da disponibilidade do backend.
11\. Inicialização do frontend.
12\. Verificação da disponibilidade do frontend.

O procedimento não reinicia:

- Windows.
- Docker Desktop.
- PostgreSQL.
- IIS.
- Outros sistemas internos.

Durante a reinicialização, a plataforma ficará
temporariamente indisponível.

### Histórico de validação

Data: 17/12/2026.

Inicio: 08:11:31.
Conclusao: 08:12:31.
Duracao: 60 segundos.

O teste confirmou a liberação das portas,
o encerramento dos processos residuais e o
funcionamento posterior do dashboard.

O tempo registrado não representa garantia
de duração para futuras reinicializações.

## 11. Consulta aos logs

### Backend

```powershell
Get-Content ".\\logs\\backend.log" -Tail 50 -Encoding UTF8
```

### Frontend

```powershell
Get-Content ".\\logs\\frontend.log" -Tail 50 -Encoding UTF8
```

### Reinicialização

```powershell
Get-Content ".\\logs\\restart.log" -Tail 50 -Encoding UTF8
```

### Acompanhamento em tempo real

```powershell
Get-Content ".\\logs\\backend.log" -Tail 20 -Wait
```

Para interromper apenas a visualização do log,
pressionar Ctrl + C.

Isso não encerra o backend.

## 12. Atualização da plataforma

As atualizações devem ocorrer em uma janela
de manutenção autorizada.

### Antes da atualização

- Verificar a disponibilidade dos serviços.
- Comunicar os usuários afetados.
- Confirmar a existência de backup válido.
- Identificar a versão atualmente instalada.
- Revisar as alterações que serão aplicadas.
- Verificar possíveis migrations.
- Definir um procedimento de recuperação.
- Confirmar espaço disponível em disco.

### Verificação do Git

```powershell
git status -sb
```

Identificar a versão atual:

```powershell
git log -1 --oneline
```

Consultar atualizações disponíveis:

```powershell
git fetch origin
```

Comparar com a branch remota:

```powershell
git log --oneline HEAD..origin/main
```

Não atualizar automaticamente caso existam
alterações locais não revisadas.

### Atualização do código

Com a atualização revisada e autorizada:

```powershell
git pull --ff-only origin main
```

Em atualizações de produção, interromper os serviços
quando necessário para evitar alterações em arquivos
utilizados pelos processos em execução.

Não executar builds sobre o frontend ativo sem
avaliar os riscos de indisponibilidade e inconsistência
dos arquivos de produção.

### Dependências do backend

```powershell
Set-Location ".\\backend"
npm ci
```

### Prisma Client

```powershell
npx prisma generate
```

### Migrations

Verificar inicialmente:

```powershell
npx prisma migrate status
```

Somente aplicar migrations revisadas e autorizadas,
após confirmar a existência de backup válido:

```powershell
npx prisma migrate deploy
```

Não executar prisma migrate reset em produção.

### Compilação do backend

```powershell
npm run build
```

Retornar à raiz:

```powershell
Set-Location ..
```

### Dependências e compilação do frontend

```powershell
Set-Location ".\\frontend"
npm ci
npm run build
```

Retornar à raiz:

```powershell
Set-Location ..
```

Caso os serviços tenham sido encerrados previamente,
confirmar que suas portas estão livres antes de
iniciar novamente as tarefas agendadas.

O script de reinicialização deve ser utilizado
quando os processos puderem ser identificados
com segurança.

## 13. Validação após atualização

Após qualquer atualização, verificar:

- Backend iniciado corretamente.
- Frontend iniciado corretamente.
- Portas internas restritas ao localhost.
- Ausência de processos duplicados.
- Acesso HTTPS.
- Tela de login.
- Autenticação.
- Dashboard.
- Consulta de produtos.
- Consulta de colaboradores.
- Consulta de estoque.
- Relatórios.
- Permissões dos usuários.
- Logs de erros.

Testes que modificam dados devem utilizar
informações autorizadas ou ambiente de testes.

## 14. Diagnóstico de problemas

### 14.1. Docker não iniciou

Possíveis causas:

- Configuração de inicialização do Windows.
- Tarefa agendada desabilitada.
- Usuário ainda não conectado.
- Falha na inicialização do WSL.
- Falha no Docker Desktop.

Verificar:

```powershell
Get-Process -Name "\*docker\*" -ErrorAction SilentlyContinue
```

```powershell
Get-ScheduledTask -TaskName "CASABELLA - Docker Desktop"
```

A inicialização do Docker depende atualmente
do login do usuário responsável.

### 14.2. PostgreSQL indisponível

Verificar:

```powershell
docker ps -a --filter "name=controle-uniformes-postgres"
```

Consultar os logs do container:

```powershell
docker logs --tail 50 controle-uniformes-postgres
```

Não remover o container ou volume antes de
identificar a causa e confirmar os backups.

### 14.3. Backend não inicia

Consultar:

```powershell
Get-Content ".\\logs\\backend.log" -Tail 50 -Encoding UTF8
```

Possíveis causas:

- Docker ainda indisponível.
- PostgreSQL indisponível.
- Credenciais incorretas.
- Variáveis de ambiente incorretas.
- Porta ocupada.
- Compilação ausente ou inválida.

O script de inicialização do backend possui
120 tentativas de verificação do PostgreSQL.

### 14.4. Frontend não inicia

Consultar:

```powershell
Get-Content ".\\logs\\frontend.log" -Tail 50 -Encoding UTF8
```

Possíveis causas:

- Backend indisponível.
- Porta ocupada.
- Compilação ausente ou inválida.
- Dependências incorretas.
- Variáveis de ambiente incorretas.

O script de inicialização do frontend possui
180 tentativas de verificação do backend.

### 14.5. Erro EADDRINUSE

Indica que a porta solicitada já está ocupada.

Verificar os processos:

```powershell
Get-NetTCPConnection `
    -LocalPort 3101,3102 `
    -State Listen `
    -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,OwningProcess
```

Identificar os processos associados:

```powershell
Get-NetTCPConnection `
    -LocalPort 3101,3102 `
    -State Listen `
    -ErrorAction SilentlyContinue |
    ForEach-Object {
        Get-CimInstance Win32\_Process `
            -Filter "ProcessId = $($\_.OwningProcess)"
    } |
    Select-Object ProcessId,ParentProcessId,Name,CommandLine |
    Format-List
```

Nunca encerrar todos os processos Node.js,
pois outros sistemas podem estar em execução.

Identificar a origem de cada processo antes
de realizar qualquer encerramento.

### 14.6. Erro HTTP 502

Possíveis causas:

- Frontend indisponível.
- Falha no proxy reverso.
- Porta 3101 incorreta.
- Serviço ainda em inicialização.

Verificar o frontend localmente:

```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 3101
```

Consultar os logs do frontend e a configuração
do IIS antes de modificar o proxy.

### 14.7. Erro de origem não autorizada

Verificar:

- UNIFORMES\_PUBLIC\_ORIGIN.
- Endereço utilizado no navegador.
- Protocolo HTTPS.
- Configuração do ARR.
- Preservação do cabeçalho Host.

Não desabilitar as verificações de segurança
para contornar erros de autenticação.

### 14.8. Erro de certificado HTTPS

Verificar:

- Data e hora do computador.
- Validade do certificado.
- Endereço IP ou nome utilizado.
- Configuração SAN do certificado.
- Confiança no certificado.
- Binding HTTPS do IIS.

Não orientar usuários a ignorar alertas
de segurança do navegador.

### 14.9. Endereço IP alterado

Consultar:

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
    Select-Object InterfaceAlias,IPAddress
```

Caso o endereço IP seja diferente do configurado,
avaliar as seguintes dependências:

- Binding HTTPS do IIS.
- Certificado digital.
- UNIFORMES\_PUBLIC\_ORIGIN.
- Endereço divulgado aos usuários.
- Documentação técnica.

Solicitar uma reserva DHCP ao responsável
pela infraestrutura de rede.

Não alterar configurações corporativas de rede
sem autorização.

## 15. Verificação de espaço em disco

```powershell
Get-PSDrive -PSProvider FileSystem |
    Select-Object Name,
        @{Name="UsadoGB";Expression={
            \[math]::Round($\_.Used / 1GB,2)
        }},
        @{Name="LivreGB";Expression={
            \[math]::Round($\_.Free / 1GB,2)
        }}
```

Verificar o crescimento dos logs:

```powershell
Get-ChildItem ".\\logs" -File |
    Select-Object Name,
        @{Name="TamanhoMB";Expression={
            \[math]::Round($\_.Length / 1MB,2)
        }},
        LastWriteTime
```

A política automática de rotação e retenção
dos logs ainda precisa ser implementada.

Não excluir logs ativos ou arquivos de backup
sem revisar sua finalidade e retenção.

## 16. Manutenção preventiva

### Diariamente

- Verificar a disponibilidade da plataforma.
- Verificar as últimas execuções de backup.
- Investigar erros relevantes.

### Semanalmente

- Verificar espaço disponível em disco.
- Revisar logs do backend e frontend.
- Verificar o estado das tarefas agendadas.
- Confirmar a existência dos backups recentes.

### Mensalmente

- Avaliar atualizações de segurança.
- Revisar usuários e permissões.
- Verificar a validade do certificado.
- Avaliar o crescimento do banco de dados.
- Realizar teste de recuperação conforme
  a política definida pelo Departamento de TI.

Essas frequências representam uma proposta
de rotina operacional e não tarefas já automatizadas.

## 17. Recuperação após falha

Em caso de indisponibilidade:

1\. Registrar a data e o horário da ocorrência.
2\. Identificar os serviços afetados.
3\. Consultar os logs.
4\. Verificar Docker e PostgreSQL.
5\. Verificar backend e frontend.
6\. Verificar IIS e conectividade.
7\. Identificar a causa provável.
8\. Aplicar a correção autorizada.
9\. Validar novamente a plataforma.
10\. Registrar o resultado da intervenção.

Em caso de perda ou corrupção de dados,
seguir o procedimento de backup e restauração.

Não restaurar backups diretamente sobre o banco
ativo sem autorização e plano de recuperação.

## 18. Procedimentos proibidos sem autorização

- Excluir volumes Docker.
- Executar docker compose down -v.
- Executar prisma migrate reset.
- Encerrar todos os processos Node.js.
- Desabilitar o firewall.
- Desabilitar verificações HTTPS.
- Compartilhar senhas ou segredos JWT.
- Excluir backups indiscriminadamente.
- Alterar diretamente dados em produção.
- Reiniciar o servidor durante utilização
  sem comunicar os usuários afetados.

## 19. Registro de manutenção

Modelo recomendado:

| Campo | Informação |
|---|---|
| Data | Data da intervenção |
| Horário inicial | Inicio da atividade |
| Horário final | Fim da atividade |
| Responsável | Profissional de TI |
| Tipo | Preventiva, corretiva ou evolutiva |
| Problema | Descrição da ocorrência |
| Ação realizada | Procedimento executado |
| Resultado | Sucesso ou falha |
| Impacto | Serviços e usuários afetados |
| Commit | Versão relacionada |
| Observações | Informações complementares |

## 20. Pendências operacionais

- Backup em armazenamento independente.
- Monitoramento automatizado dos serviços.
- Rotação automática dos logs.
- Validação do acesso em outro computador.
- Reserva do endereço IP.
- Avaliação de servidor definitivo.
- Inicialização independente de login.
- Procedimento completo de atualização e rollback
  testado em ambiente separado.

## 21. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH.
- Documento: Manual de manutenção.
- Versão: 1.0.
- Data: 17/12/2026.
- Responsável: Departamento de TI.
