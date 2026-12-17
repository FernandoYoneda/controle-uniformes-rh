# CASABELLA - Manual de Implantação

## 1. Objetivo

Documentar os procedimentos necessários para instalar,
configurar e disponibilizar a plataforma Controle de
Uniformes RH da CASABELLA em ambiente interno.

## 2. Pré-requisitos

### Softwares

- Windows com suporte ao IIS.
- Node.js 24.15.0.
- npm 11.6.2.
- Git.
- Docker Desktop.
- Docker Compose.
- PowerShell.
- IIS URL Rewrite 2.1.
- Application Request Routing 3.0.

As versões utilizadas representam o ambiente validado
durante a implantação original.

Novas versões devem ser avaliadas quanto à compatibilidade.

### Infraestrutura

- Computador dedicado ou servidor.
- Conexão estável com a rede corporativa.
- Espaço disponível para aplicação, banco e backups.
- Endereço IP reservado, preferencialmente.
- Permissões administrativas para configuração inicial.
- Sistema operacional com suporte de segurança ativo.

## 3. Repositório

Repositório oficial:

https://github.com/FernandoYoneda/controle-uniformes-rh.git

Branch principal: main.

Para uma nova instalação:

```powershell
git clone https://github.com/FernandoYoneda/controle-uniformes-rh.git
cd controle-uniformes-rh
```

O usuário responsável deverá possuir autorização
para acessar o repositório.

## 4. Configuração das variáveis de ambiente

Os arquivos de ambiente não são armazenados no Git.

Devem ser configurados antes da inicialização:

- .env na raiz do projeto.
- backend/.env.
- frontend/.env.local.

### Banco de dados

Configurar a senha do PostgreSQL no arquivo .env,
conforme as variáveis exigidas pelo docker-compose.yml.

### Backend

Configurar:

- DATABASE\_URL.
- Segredo de autenticação JWT.
- Demais variáveis exigidas pela aplicação.

A conexão com o PostgreSQL utiliza:

- Host: 127.0.0.1.
- Porta: 5436.
- Banco: controle\_uniformes.

### Frontend

Configuração utilizada no ambiente atual:

```env
UNIFORMES\_API\_URL=http://127.0.0.1:3102
UNIFORMES\_PUBLIC\_ORIGIN=https://192.168.1.157
```

Caso o endereço público seja alterado, a variável
UNIFORMES\_PUBLIC\_ORIGIN deverá ser atualizada.

Nunca utilizar senhas ou segredos de exemplo
em um ambiente definitivo.

## 5. Configuração do PostgreSQL

Iniciar o Docker Desktop.

Na raiz do projeto, validar o Docker Compose:

```powershell
docker compose config --quiet
```

Criar e iniciar o container:

```powershell
docker compose up -d
```

Verificar o estado:

```powershell
docker compose ps
```

Verificar a disponibilidade do banco:

```powershell
docker inspect --format '{{.State.Health.Status}}' controle-uniformes-postgres
```

Resultado esperado:

    healthy

### Configuração atual

- Imagem: postgres:16-alpine.
- Container: controle-uniformes-postgres.
- Porta local: 5436.
- Porta interna: 5432.
- Política de reinicialização: unless-stopped.
- Persistência: volume Docker.

Nunca executar docker compose down -v em um ambiente
com dados importantes sem um procedimento autorizado
de recuperação ou substituição do banco.

## 6. Instalação do backend

Acessar a pasta do backend:

```powershell
Set-Location ".\\backend"
```

Instalar as dependências:

```powershell
npm ci
```

Validar o schema Prisma:

```powershell
npx prisma validate
```

Gerar o Prisma Client:

```powershell
npx prisma generate
```

Verificar o estado das migrations:

```powershell
npx prisma migrate status
```

Em uma instalação nova, aplicar as migrations:

```powershell
npx prisma migrate deploy
```

Para bancos restaurados ou existentes, avaliar o estado
das migrations e realizar backup antes de aplicá-las.

Não executar migrations de desenvolvimento ou reset
do banco em produção.

Compilar o backend:

```powershell
npm run build
```

Arquivo de execução em produção:

    backend/dist/src/main.js

Retornar à raiz:

```powershell
Set-Location ..
```

O cadastro inicial dos usuários deverá seguir o
procedimento autorizado de configuração de acesso.

Não executar seeds indiscriminadamente sobre
um banco de dados existente.

## 7. Instalação do frontend

Acessar a pasta do frontend:

```powershell
Set-Location ".\\frontend"
```

Instalar as dependências:

```powershell
npm ci
```

Compilar a aplicação:

```powershell
npm run build
```

Retornar à raiz:

```powershell
Set-Location ..
```

O frontend deverá executar em modo de produção,
no endereço 127.0.0.1 e na porta 3101.

## 8. Configuração do IIS

A instalação e configuração do IIS devem ser realizadas
por um profissional autorizado, utilizando permissões
administrativas.

Componentes necessários:

- Internet Information Services.
- Console de gerenciamento do IIS.
- URL Rewrite.
- Application Request Routing.

Criar o diretório:

    C:\\inetpub\\casabella-uniformes

Criar um site IIS com os seguintes parâmetros:

| Propriedade | Valor atual |
|---|---|
| Nome | CASABELLA-Uniformes |
| Diretório | C:\\inetpub\\casabella-uniformes |
| Protocolo | HTTPS |
| Endereço IP | 192.168.1.157 |
| Porta | 443 |

Preservar os demais sites existentes no IIS.

## 9. Configuração do ARR

No PowerShell administrativo:

```powershell
$appcmd = "$env:windir\\System32\\inetsrv\\appcmd.exe"
```

Habilitar o proxy:

```powershell
\& $appcmd set config -section:system.webServer/proxy /enabled:"True" /commit:apphost
```

Preservar o cabeçalho Host:

```powershell
\& $appcmd set config -section:system.webServer/proxy /preserveHostHeader:"True" /commit:apphost
```

Essas configurações possuem abrangência global no IIS.

Avaliar possíveis impactos sobre outros sites antes
de modificar um servidor compartilhado.

## 10. Configuração do proxy reverso

No site CASABELLA-Uniformes, configurar uma regra
de entrada no IIS URL Rewrite.

Parâmetros:

- Nome: CASABELLA-NextJS-Proxy.
- Expressão: (.\*).
- Tipo de ação: Rewrite.
- Destino: http://127.0.0.1:3101/{R:1}.
- Preservar a query string.
- Interromper o processamento de regras posteriores.

O IIS recebe a comunicação HTTPS e encaminha
as requisições ao frontend local.

## 11. Configuração do certificado HTTPS

Preferencialmente, utilizar um certificado emitido
por uma autoridade certificadora confiável da empresa.

Na implantação original, foi utilizado um certificado
autoassinado com as seguintes características:

- Nome: CASABELLA-Uniformes.
- SAN: endereço IP 192.168.1.157.
- Algoritmo: RSA 2048.
- Assinatura: SHA-256.
- Validade até: 16/12/2028.

O certificado deve ser associado ao binding HTTPS
do site CASABELLA-Uniformes.

A distribuição do certificado público deve ser
autorizada pelo Departamento de TI.

Nunca compartilhar a chave privada do certificado.

Caso o endereço IP seja alterado, será necessário
avaliar a emissão de um novo certificado e atualizar
as configurações correspondentes.

## 12. Inicialização automática do Docker Desktop

A inicialização nativa do Docker apresentou
comportamento inconsistente no Windows.

Foi criada uma tarefa agendada independente
para garantir sua execução após o login.

### Configuração

- Nome: CASABELLA - Docker Desktop.
- Gatilho: ao entrar no Windows.
- Usuário: conta responsável pela hospedagem.
- Executável:

    C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe

- Nível de execução: limitado.
- Limite de execução: sem limite.
- Múltiplas instâncias da tarefa: IgnoreNew.

### Registro da tarefa

Executar utilizando a conta responsável:

```powershell
$usuario = "$env:USERDOMAIN\\$env:USERNAME"

$acao = New-ScheduledTaskAction `
    -Execute "C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe" `
    -WorkingDirectory "C:\\Program Files\\Docker\\Docker"

$gatilho = New-ScheduledTaskTrigger `
    -AtLogOn `
    -User $usuario

$configuracao = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -ExecutionTimeLimit (\[TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries

Register-ScheduledTask `
    -TaskName "CASABELLA - Docker Desktop" `
    -Action $acao `
    -Trigger $gatilho `
    -Settings $configuracao `
    -User $usuario `
    -RunLevel Limited
```

Verificar se a tarefa já existe antes de executar
o procedimento em um ambiente configurado.

## 13. Inicialização automática da aplicação

Os scripts de inicialização estão versionados:

- scripts/start-backend.ps1.
- scripts/start-frontend.ps1.

As tarefas devem executar utilizando a conta
responsável pela hospedagem.

Executar na raiz do projeto:

```powershell
$usuario = "$env:USERDOMAIN\\$env:USERNAME"

$servicos = @(
    @{
        Nome = "CASABELLA - Backend"
        Script = "start-backend.ps1"
    },
    @{
        Nome = "CASABELLA - Frontend"
        Script = "start-frontend.ps1"
    }
)

foreach ($servico in $servicos) {

    $scriptPath = (
        Resolve-Path ".\\scripts\\$($servico.Script)"
    ).Path

    $acao = New-ScheduledTaskAction `
        -Execute "powershell.exe" `
        -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$scriptPath`""

    $gatilho = New-ScheduledTaskTrigger `
        -AtLogOn `
        -User $usuario

    $configuracao = New-ScheduledTaskSettingsSet `
        -StartWhenAvailable `
        -RestartCount 3 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit (\[TimeSpan]::Zero) `
        -MultipleInstances IgnoreNew

    Register-ScheduledTask `
        -TaskName $servico.Nome `
        -Action $acao `
        -Trigger $gatilho `
        -Settings $configuracao `
        -User $usuario `
        -RunLevel Limited
}
```

Verificar previamente se as tarefas já existem.

O uso de ExecutionPolicy Bypass está limitado
ao processo PowerShell iniciado pela tarefa.

Somente scripts confiáveis e revisados devem ser
executados dessa forma.

## 14. Inicialização inicial dos serviços

Com o Docker e PostgreSQL disponíveis:

```powershell
Start-ScheduledTask -TaskName "CASABELLA - Backend"
```

Verificar o log:

```powershell
Get-Content ".\\logs\\backend.log" -Tail 20
```

Após confirmar que o backend iniciou:

```powershell
Start-ScheduledTask -TaskName "CASABELLA - Frontend"
```

Verificar o log:

```powershell
Get-Content ".\\logs\\frontend.log" -Tail 20
```

## 15. Validação das portas

Executar:

```powershell
Get-NetTCPConnection `
    -LocalPort 3101,3102,5436 `
    -State Listen |
    Select-Object LocalAddress,LocalPort,State,OwningProcess
```

Os serviços internos devem estar vinculados
ao endereço 127.0.0.1.

A porta HTTPS deve ser disponibilizada pelo IIS.

## 16. Validação da plataforma

Acessar:

    https://192.168.1.157

Validar:

- Certificado HTTPS.
- Tela de login.
- Autenticação.
- Dashboard.
- Consulta de produtos.
- Consulta de estoque.
- Cadastro de colaboradores.
- Relatórios.
- Permissões de acesso.

Testes que alteram informações devem ser realizados
em ambiente apropriado ou com dados autorizados.

## 17. Validação após reinicialização

Após salvar os trabalhos e confirmar uma janela
de manutenção autorizada, reiniciar o computador.

Realizar login no Windows e verificar:

- Docker Desktop iniciado automaticamente.
- PostgreSQL disponível.
- Backend em execução.
- Frontend em execução.
- IIS disponível.
- Plataforma acessível por HTTPS.

Não iniciar os serviços manualmente durante
o teste de inicialização automática.

## 18. Validação em outro computador

Em outro computador autorizado da rede:

```powershell
Test-NetConnection -ComputerName 192.168.1.157 -Port 443
```

Resultado esperado:

    TcpTestSucceeded : True

O endereço de origem deve ser diferente do IP
do computador de hospedagem.

Validar posteriormente a confiança no certificado
e a autenticação na plataforma.

Essa etapa ainda não foi concluída na implantação original.

## 19. Backup antes da liberação

Antes de disponibilizar a aplicação para uso definitivo:

- Configurar as tarefas de backup.
- Validar a geração dos arquivos.
- Testar a restauração em banco separado.
- Configurar armazenamento independente.
- Documentar a política de retenção.
- Definir os responsáveis pela recuperação.

## 20. Critérios de liberação

- Serviços iniciados automaticamente.
- Acesso HTTPS funcionando.
- Certificado confiável nos computadores autorizados.
- Portas internas restritas.
- Acesso remoto validado.
- Permissões dos usuários verificadas.
- Backup e restauração testados.
- Dados definitivos preparados.
- Endereço IP estável.
- Aprovação do Departamento de TI e RH.

## 21. Limitações da implantação atual

- Inicialização dependente do login no Windows.
- Endereço IP atribuído por DHCP.
- Certificado HTTPS autoassinado.
- Acesso em outro computador ainda não validado.
- Backups armazenados no mesmo equipamento.
- Ausência de servidor redundante.
- Necessidade de avaliação da hospedagem definitiva.

A configuração atual não garante disponibilidade
sem um usuário conectado ao Windows.

## 22. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH.
- Documento: Manual de implantação.
- Versão: 1.0.
- Data: 17/12/2026.
- Responsável: Departamento de TI.
