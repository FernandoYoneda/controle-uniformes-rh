# CASABELLA - Manual de Migração

## 1. Objetivo

Documentar os procedimentos necessários para transferir
a plataforma Controle de Uniformes RH da CASABELLA
para outro computador ou servidor definitivo.

A migração deverá preservar os dados, usuários,
permissões, funcionalidades e históricos da aplicação.

## 2. Ambiente de origem

| Componente | Configuração atual |
|---|---|
| Computador | DESKTOP-MDHQ8FC |
| Sistema operacional | Windows |
| Processador | Intel Core i5-12450HX |
| Memória RAM | 16 GB |
| Endereço IP | 192.168.1.157 |
| Banco de dados | PostgreSQL 16 |
| Backend | NestJS |
| Frontend | Next.js |
| Proxy reverso | IIS / ARR |
| Comunicação | HTTPS |
| Containers | Docker Desktop |
| Versionamento | GitHub |

A hospedagem atual depende do login do usuário
responsável no Windows.

## 3. Repositório oficial

Endereço:

https://github.com/FernandoYoneda/controle-uniformes-rh.git

Branch principal:

    main

O repositório contém o código-fonte, migrations,
scripts de inicialização e documentação técnica.

Os dados do PostgreSQL e as credenciais não estão
incluídos no repositório.

## 4. Requisitos sugeridos para o servidor definitivo

### Configuração inicial sugerida

- Processador com pelo menos 4 núcleos.
- Memória RAM de 16 GB.
- Armazenamento SSD de 256 GB ou superior.
- Conexão de rede cabeada.
- Endereço IP reservado.
- Sistema operacional com suporte ativo.
- Armazenamento independente para backups.
- Proteção elétrica por nobreak.
- Antivírus corporativo.
- Controle de acesso administrativo.

Esses requisitos representam uma referência inicial.

O dimensionamento definitivo deverá considerar
a quantidade de usuários, volume de dados,
crescimento previsto e outros sistemas hospedados.

A escolha do sistema operacional deverá considerar
a compatibilidade e o licenciamento do Docker,
IIS e demais componentes.

O Docker Desktop não deve ser tratado como uma
solução suportada para Windows Server.

Caso seja utilizado Windows Server ou Linux,
a arquitetura de execução dos containers e dos
serviços deverá ser adaptada e validada.

## 5. Planejamento da migração

Antes de iniciar:

- Definir o servidor de destino.
- Confirmar a autorização da empresa.
- Definir uma janela de manutenção.
- Comunicar os usuários afetados.
- Verificar a capacidade do servidor.
- Identificar os sistemas já hospedados.
- Definir o novo endereço de acesso.
- Preparar os backups.
- Definir um plano de retorno.
- Designar os responsáveis pela migração.
- Estabelecer os critérios de aceitação.

Não desativar o ambiente original antes
da validação completa do novo ambiente.

## 6. Inventário dos componentes

### Código-fonte

- Backend.
- Frontend.
- Migrations do Prisma.
- Scripts PowerShell.
- Docker Compose.
- Documentação técnica.

### Configurações locais

- .env da raiz do projeto.
- backend/.env.
- frontend/.env.local.
- Configurações do IIS.
- Configurações do ARR.
- Regras de URL Rewrite.
- Tarefas agendadas.
- Configuração do certificado HTTPS.
- Configuração das rotinas de backup.

### Dados

- Banco de dados PostgreSQL.
- Arquivos de backup.
- Arquivos externos utilizados pela aplicação,
  quando aplicável.
- Documentos que precisam ser preservados.
- Logs necessários para rastreabilidade.

## 7. Identificação da versão atual

Na raiz do projeto:

```powershell
git status -sb
```

Identificar o commit instalado:

```powershell
git log -1 --oneline
```

Registrar a versão antes da migração.

Preferencialmente, instalar inicialmente
a mesma versão no servidor de destino.

Evitar realizar uma atualização funcional
simultaneamente à migração da infraestrutura.

## 8. Backup antes da migração

Executar uma rotina de backup:

```powershell
Start-ScheduledTask -TaskName "CASABELLA - Backup PostgreSQL"
```

Aguardar a conclusão e verificar:

- Código de retorno da tarefa.
- Arquivo de backup gerado.
- Data e horário.
- Tamanho do arquivo.
- Logs da operação.
- Possibilidade de restauração.

O backup inicial permite preparar e testar
o novo ambiente antes da migração definitiva.

Um novo backup deverá ser gerado no momento
da transferência final dos dados.

## 9. Verificação do arquivo de backup

Selecionar o backup:

```powershell
$backup = Get-ChildItem ".\\backend\\backups" `
    -Filter "\*.dump" `
    -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if (-not $backup) {
    throw "Nenhum backup encontrado."
}

$backup | Select-Object Name,Length,FullName
```

Gerar a impressão digital SHA-256:

```powershell
Get-FileHash -LiteralPath $backup.FullName -Algorithm SHA256
```

Registrar o resultado.

Após transferir o arquivo ao servidor de destino,
calcular novamente o hash e comparar os valores.

Os hashes devem ser iguais.

A comparação do hash verifica a integridade
da transferência, mas não substitui o teste
de restauração do banco de dados.

## 10. Preparação do servidor de destino

Instalar os componentes compatíveis com
a arquitetura escolhida:

- Node.js.
- npm.
- Git.
- PostgreSQL ou mecanismo de containers.
- Docker Compose, quando aplicável.
- Proxy reverso.
- PowerShell, quando aplicável.
- Gerenciador de serviços.
- Ferramentas de backup.
- Ferramentas de monitoramento.

Consultar o documento IMPLANTACAO.md
para reproduzir o ambiente Windows original.

Caso seja utilizado outro sistema operacional,
adaptar os procedimentos de instalação,
inicialização e gerenciamento dos serviços.

## 11. Transferência do código-fonte

No servidor de destino:

```powershell
git clone https://github.com/FernandoYoneda/controle-uniformes-rh.git
```

Acessar o projeto:

```powershell
Set-Location ".\\controle-uniformes-rh"
```

Verificar a versão:

```powershell
git log -1 --oneline
```

Confirmar a correspondência com a versão
registrada no computador de origem.

Caso necessário, selecionar o commit autorizado
para a migração.

## 12. Configuração das variáveis de ambiente

Preparar os arquivos:

    .env
    backend/.env
    frontend/.env.local

Transferir as configurações sensíveis somente
por canais corporativos autorizados e protegidos.

Não publicar credenciais no GitHub.

Configurar corretamente:

- Senha do PostgreSQL.
- DATABASE\_URL.
- Segredo JWT.
- Endereço da API.
- Endereço público HTTPS.
- Demais configurações exigidas pela aplicação.

Caso seja necessário substituir segredos JWT,
considerar a invalidação das sessões existentes.

## 13. Configuração das portas

Portas utilizadas atualmente:

| Serviço | Porta |
|---|---|
| HTTPS | 443 |
| Frontend | 3101 |
| Backend | 3102 |
| PostgreSQL | 5436 |

Antes da instalação, verificar se essas portas
estão disponíveis no servidor de destino.

Em um ambiente Windows:

```powershell
Get-NetTCPConnection `
    -LocalPort 443,3101,3102,5436 `
    -State Listen `
    -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,OwningProcess
```

Não encerrar processos existentes sem identificar
os sistemas aos quais pertencem.

O frontend, backend e PostgreSQL devem permanecer
restritos ao acesso local ou a uma rede interna
privada apropriada à arquitetura adotada.

## 14. Preparação do PostgreSQL

Na arquitetura Docker original, executar:

```powershell
docker compose config --quiet
```

Iniciar o container:

```powershell
docker compose up -d
```

Validar:

```powershell
docker inspect --format '{{.State.Health.Status}}' controle-uniformes-postgres
```

Resultado esperado:

    healthy

Confirmar que o banco de destino é novo,
está vazio e foi reservado para a migração.

Não restaurar o backup sobre um banco existente
sem avaliar os dados que serão afetados.

## 15. Transferência do backup

Transferir o arquivo .dump selecionado
para o servidor de destino.

Exemplo de diretório protegido:

    C:\\Backups\\CASABELLA\\Migracao

Conferir:

- Nome do arquivo.
- Tamanho.
- Data de geração.
- Hash SHA-256.
- Permissões de acesso.
- Integridade da transferência.

Os backups podem conter informações pessoais
dos colaboradores e devem ser protegidos.

## 16. Restauração no servidor de destino

ATENÇÃO:

Os procedimentos desta seção devem ser executados
exclusivamente no servidor de destino, após
confirmar que o banco está vazio.

Não executar no banco de produção original.

### Selecionar o arquivo

```powershell
$backup = Get-Item "CAMINHO\_DO\_BACKUP\_VALIDADO.dump"
```

Substituir o caminho pelo arquivo autorizado.

### Copiar para o container

```powershell
docker cp $backup.FullName controle-uniformes-postgres:/tmp/casabella-migracao.dump
```

Verificar se a transferência ocorreu sem erros.

### Validar a estrutura do backup

```powershell
docker exec controle-uniformes-postgres pg\_restore `
    --list /tmp/casabella-migracao.dump
```

Confirmar que o arquivo pode ser interpretado
corretamente pelo PostgreSQL.

### Restaurar o banco de destino

Após confirmar que o banco controle\_uniformes
do servidor de destino está vazio:

```powershell
docker exec controle-uniformes-postgres pg\_restore `
    -U uniformes `
    -d controle\_uniformes `
    --no-owner `
    --no-privileges `
    --exit-on-error `
    --single-transaction `
    /tmp/casabella-migracao.dump
```

Verificar imediatamente:

```powershell
$LASTEXITCODE
```

Resultado esperado:

    0

Caso ocorra erro, interromper o procedimento
e investigar antes de realizar novas tentativas.

Não utilizar opções de exclusão automática
de objetos existentes sem autorização.

## 17. Validação do banco restaurado

Consultar as tabelas:

```powershell
docker exec controle-uniformes-postgres psql `
    -U uniformes `
    -d controle\_uniformes `
    -c '\\dt'
```

Comparar com o ambiente original:

- Quantidade de colaboradores.
- Quantidade de lojas.
- Quantidade de produtos.
- Numerações cadastradas.
- Estoque de uniformes.
- Compras.
- Entregas.
- Devoluções.
- Descartes.
- Transferências.
- Usuários.
- Histórico de movimentações.
- Indicadores financeiros.

A comparação deve considerar o momento
em que o backup foi gerado.

## 18. Preparação do backend

Acessar a pasta:

```powershell
Set-Location ".\\backend"
```

Instalar dependências:

```powershell
npm ci
```

Validar o schema:

```powershell
npx prisma validate
```

Gerar o Prisma Client:

```powershell
npx prisma generate
```

Verificar migrations:

```powershell
npx prisma migrate status
```

O backup restaurado deve conter o histórico
das migrations existentes no banco original.

Caso existam migrations pendentes, avaliar
a compatibilidade entre o código e o banco.

Não executar migrations adicionais sem revisão.

Não executar seeds sobre o banco restaurado
sem avaliar seu comportamento.

Compilar:

```powershell
npm run build
```

Retornar à raiz:

```powershell
Set-Location ..
```

## 19. Preparação do frontend

Acessar:


```powershell
Set-Location ".\frontend"
npm ci
npm run build
Set-Location ..
```

Confirmar previamente as configurações do arquivo
.env.local e a disponibilidade das dependências.

## 20. Configuração do endereço definitivo

O endereço atual é:

    https://192.168.1.157

No servidor definitivo, recomenda-se utilizar
um nome DNS interno autorizado pela empresa.

Atualizar conforme necessário:

- DNS interno.
- Endereço IP reservado.
- Binding HTTPS.
- Certificado digital.
- UNIFORMES_PUBLIC_ORIGIN.
- Configuração do proxy reverso.
- Documentação técnica.
- Scripts com endereço fixo.
- Atalhos utilizados pelos usuários.

## 21. Configuração do HTTPS

Preferencialmente, utilizar um certificado
emitido por uma autoridade confiável.

O certificado deve corresponder ao nome
ou endereço público da aplicação.

O certificado autoassinado original foi
emitido para o IP 192.168.1.157.

Sua chave privada foi configurada
como não exportável.

Para outro servidor, planejar a emissão
de um novo certificado apropriado.

A cópia do arquivo público .cer não permite,
isoladamente, reproduzir o certificado
de servidor com sua chave privada.

Validar a confiança do certificado
nos computadores autorizados.

## 22. Configuração do proxy reverso

Na arquitetura original:

- IIS.
- URL Rewrite.
- Application Request Routing.
- HTTPS na porta 443.
- Frontend local na porta 3101.
- Preservação do cabeçalho Host.

Consultar IMPLANTACAO.md para reproduzir
as configurações do ambiente Windows.

Preservar os demais sites existentes
no servidor de destino.

Caso outra tecnologia de proxy seja utilizada,
validar o encaminhamento das requisições,
cookies, cabeçalhos e autenticação.

## 23. Inicialização automática

Na hospedagem atual são utilizadas as tarefas:

- CASABELLA - Docker Desktop.
- CASABELLA - Backend.
- CASABELLA - Frontend.

Scripts versionados:

    scripts/start-backend.ps1
    scripts/start-frontend.ps1
    scripts/restart-casabella.ps1

Em uma instalação Windows equivalente,
consultar IMPLANTACAO.md para cadastrar
as tarefas novamente.

Os caminhos devem corresponder ao novo
diretório de instalação.

Não copiar referências ao usuário Windows
do computador anterior sem adaptação.

Para um servidor definitivo, priorizar
uma arquitetura de serviços que funcione
independentemente de login interativo.

Essa modalidade ainda precisa ser
implementada e validada.

## 24. Migração das rotinas de backup

Reconfigurar:

- Backup diário das 02:00.
- Backup diário das 18:00.
- Retenção de 30 dias.
- Diretórios de armazenamento.
- Registros das operações.
- Permissões de acesso.

A segunda rotina utiliza scripts existentes em:

    C:\Backups\CASABELLA\Scripts

Esses arquivos não estão atualmente
no repositório principal.

Preservar e revisar os scripts antes
de desativar o computador original.

Implantar armazenamento independente
e verificar a recuperação dos backups.

## 25. Testes antes da migração definitiva

### Infraestrutura

- Banco de dados disponível.
- Backend iniciado.
- Frontend iniciado.
- Proxy reverso funcionando.
- HTTPS funcionando.
- Certificado confiável.
- Portas internas protegidas.
- Inicialização automática validada.
- Backup funcionando.
- Restauração testada.

### Funcionalidades

- Login.
- Permissões de administrador.
- Permissões de usuário RH.
- Dashboard.
- Cadastro de produtos.
- Controle de estoque.
- Cadastro de lojas.
- Cadastro de colaboradores.
- Importação de Excel.
- Compras.
- Entregas.
- Devoluções.
- Descartes.
- Transferências.
- Comprovantes PDF.
- Relatórios Excel.
- Indicadores financeiros.

Utilizar dados de teste ou operações autorizadas.

Não introduzir movimentações de teste
no banco definitivo sem planejamento.

## 26. Migração definitiva

Após validar o novo ambiente:

1. Comunicar o início da manutenção.
2. Impedir novas movimentações no ambiente original.
3. Encerrar os serviços da aplicação com segurança.
4. Confirmar que não existem gravações pendentes.
5. Gerar um backup final do PostgreSQL.
6. Verificar a integridade do backup.
7. Transferir o arquivo ao servidor de destino.
8. Preparar um banco vazio para a restauração final.
9. Restaurar o backup final.
10. Validar a estrutura e os registros.
11. Configurar a aplicação para o banco restaurado.
12. Iniciar os serviços do novo ambiente.
13. Validar a autenticação e o dashboard.
14. Validar os relatórios e indicadores.
15. Testar o acesso em outro computador.
16. Atualizar os endereços utilizados pelo RH.
17. Obter aprovação dos responsáveis.
18. Registrar a conclusão da migração.

Não permitir movimentações simultâneas
nos dois ambientes durante a transferência.

O ambiente de testes preparado anteriormente
não deve receber a restauração final diretamente
sobre tabelas já preenchidas.

## 27. Plano de retorno

Caso a migração apresente falhas:

1. Suspender o acesso ao novo ambiente.
2. Identificar a causa da falha.
3. Preservar os registros e logs.
4. Verificar se houve novas movimentações.
5. Avaliar a necessidade de recuperar esses dados.
6. Restaurar o acesso ao ambiente original,
   mediante autorização.
7. Validar a operação.
8. Comunicar os responsáveis.
9. Planejar uma nova tentativa de migração.

Caso existam movimentações no novo ambiente,
não retornar automaticamente ao banco antigo.

Essa operação poderá causar perda de dados.

O retorno deverá incluir um procedimento
de reconciliação das informações.

## 28. Preservação do ambiente original

Após a migração:

- Manter o ambiente original protegido.
- Preservar os backups anteriores.
- Impedir novas movimentações no banco antigo.
- Manter os registros necessários.
- Desabilitar tarefas que possam causar conflito.
- Definir um período de observação.
- Aguardar autorização para desativação definitiva.

Não excluir imediatamente o banco original,
volumes Docker ou arquivos de backup.

O período de preservação deverá ser definido
pelos responsáveis da empresa.

## 29. Checklist de aceitação

- [ ] Servidor de destino aprovado.
- [ ] Código-fonte instalado.
- [ ] Versão da aplicação validada.
- [ ] Variáveis de ambiente configuradas.
- [ ] PostgreSQL disponível.
- [ ] Backup final realizado.
- [ ] Integridade da transferência verificada.
- [ ] Banco de dados restaurado.
- [ ] Quantidade de registros conferida.
- [ ] Backend compilado.
- [ ] Frontend compilado.
- [ ] Proxy reverso configurado.
- [ ] Certificado HTTPS válido.
- [ ] Endereço definitivo configurado.
- [ ] Portas internas protegidas.
- [ ] Inicialização automática validada.
- [ ] Reinicialização dos serviços validada.
- [ ] Backup automático configurado.
- [ ] Armazenamento independente configurado.
- [ ] Restauração testada.
- [ ] Acesso em outro computador validado.
- [ ] Autenticação validada.
- [ ] Permissões validadas.
- [ ] Dashboard validado.
- [ ] Relatórios validados.
- [ ] Comprovantes validados.
- [ ] Plano de retorno preparado.
- [ ] Documentação atualizada.
- [ ] Aprovação do Departamento de TI.
- [ ] Aprovação dos responsáveis pelo RH.

## 30. Registro da migração

| Campo | Informação |
|---|---|
| Data | Data da migração |
| Responsável | Profissional de TI |
| Servidor de origem | Identificação |
| Servidor de destino | Identificação |
| Versão da aplicação | Commit Git |
| Banco de dados | Versão PostgreSQL |
| Backup utilizado | Nome do arquivo |
| Hash SHA-256 | Resultado registrado |
| Endereço anterior | URL original |
| Endereço definitivo | Nova URL |
| Horário inicial | Inicio da manutenção |
| Horário final | Fim da manutenção |
| Tempo de indisponibilidade | Tempo registrado |
| Resultado | Sucesso ou falha |
| Aprovação | Responsáveis |
| Observações | Informações complementares |

## 31. Situação atual

A plataforma encontra-se funcionando
no computador de hospedagem original.

Foram validados:

- Inicialização automática após login.
- Funcionamento em modo de produção.
- HTTPS no computador de hospedagem.
- Reinicialização controlada dos serviços.
- Restrição das portas internas.
- Backup do PostgreSQL.
- Restauração em banco de testes.
- Versionamento do código-fonte.

A migração integral para outro servidor
ainda não foi executada.

Os procedimentos deste documento representam
um plano técnico que deverá ser validado
durante uma futura migração.

## 32. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH.
- Documento: Manual de migração.
- Versão: 1.0.
- Data: 17/12/2026.
- Responsável: Departamento de TI.
