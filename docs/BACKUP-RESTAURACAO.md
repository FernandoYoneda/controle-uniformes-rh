# CASABELLA - Manual de Backup e Restauração

## 1. Objetivo

Documentar os procedimentos de proteção, backup,
verificação e recuperação do banco de dados da
plataforma Controle de Uniformes RH da CASABELLA.

O objetivo é reduzir os riscos de perda de informações
e permitir a recuperação dos dados em caso de falhas.

## 2. Configuração do banco de dados

| Propriedade | Valor |
|---|---|
| Banco de dados | PostgreSQL 16 |
| Imagem Docker | postgres:16-alpine |
| Container | controle-uniformes-postgres |
| Database | controle\_uniformes |
| Usuario PostgreSQL | uniformes |
| Endereço local | 127.0.0.1 |
| Porta local | 5436 |
| Porta interna | 5432 |
| Persistência | Volume Docker |

As senhas e demais credenciais são mantidas
em arquivos de ambiente não versionados.

## 3. Informações protegidas pelo backup

O backup do PostgreSQL contempla os dados
armazenados no banco da aplicação, incluindo:

- Produtos.
- Numerações.
- Estoque de uniformes.
- Colaboradores.
- Lojas.
- Compras.
- Entregas.
- Devoluções.
- Descartes.
- Transferências de colaboradores.
- Movimentações de estoque.
- Informações financeiras.
- Usuários e permissões.
- Histórico de operações.
- Estrutura do banco de dados.

Arquivos externos ao banco de dados não são
necessariamente contemplados pelo pg\_dump.

## 4. Estratégia atual de backup

A plataforma possui duas rotinas de backup
configuradas no Agendador de Tarefas do Windows.

| Rotina | Horário | Retenção |
|---|---|---|
| CASABELLA - Backup PostgreSQL | 02:00 | 30 dias |
| CASABELLA - Backup PostgreSQL Diario | 18:00 | 30 dias |

Os backups utilizam o formato customizado
do PostgreSQL, com extensão .dump.

As duas rotinas foram testadas por meio
da execução manual das tarefas agendadas.

A execução contínua nos horários programados
ainda precisa ser monitorada.

## 5. Primeira rotina de backup

### Identificação

Nome da tarefa:

    CASABELLA - Backup PostgreSQL

Horário programado:

    02:00

Script versionado:

    backend/scripts/backup-casabella.ps1

Diretório de armazenamento:

    backend/backups/

Diretório de logs:

    backend/backups/logs/

### Funcionamento

A rotina realiza:

1\. Verificação da disponibilidade do Docker.
2\. Geração do backup utilizando pg\_dump.
3\. Criação do arquivo temporário.
4\. Transferência do backup para o Windows.
5\. Verificação do arquivo gerado.
6\. Finalização do arquivo com extensão .dump.
7\. Limpeza dos backups conforme a retenção.
8\. Registro das operações.

### Padrão de nomenclatura

    uniformes-backup-AAAAMMDD-HHMMSS.dump

### Último teste documentado

Data: 16/12/2026.

Arquivo:

    uniformes-backup-20261216-111333.dump

Tamanho registrado:

    37415 bytes

Resultado da tarefa:

    0 - Sucesso

## 6. Segunda rotina de backup

### Identificação

Nome da tarefa:

    CASABELLA - Backup PostgreSQL Diario

Horário programado:

    18:00

Diretório principal:

    C:\\Backups\\CASABELLA

Diretório dos arquivos:

    C:\\Backups\\CASABELLA\\PostgreSQL

Diretório dos scripts:

    C:\\Backups\\CASABELLA\\Scripts

### Scripts utilizados

    Backup-CASABELLA.ps1

    Executar-Backup-Agendado.ps1

O segundo script controla a execução,
verifica a criação de um novo arquivo
e registra o resultado da operação.

### Arquivo de log

    C:\\Backups\\CASABELLA\\Scripts\\backup-agendado.log

### Padrão de nomenclatura

    casabella\_auto\_AAAAMMDD\_HHMMSS\_mmm.dump

### Último teste documentado

Data: 16/12/2026.

Arquivo:

    casabella\_auto\_20261216\_132918\_492.dump

Tamanho registrado:

    37415 bytes

Resultado da tarefa:

    0 - Sucesso

Os scripts desta segunda rotina estão fora
do repositório principal e precisam ser
preservados durante uma eventual migração.

## 7. Política de retenção

As duas rotinas possuem retenção de 30 dias.

A política tem como objetivo preservar
um histórico recente dos arquivos de backup
sem comprometer excessivamente o armazenamento.

A exclusão de arquivos antigos deve respeitar
as necessidades operacionais e as políticas
de retenção da empresa.

Não excluir backups manualmente sem verificar
a existência de outras cópias válidas.

## 8. Verificação das tarefas de backup

Executar no PowerShell:

```powershell
Get-ScheduledTask -TaskName "CASABELLA\*Backup\*" |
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

Resultado esperado após uma execução concluída:

    Resultado: 0

O código de sucesso deve ser acompanhado
da verificação dos arquivos e logs.

## 9. Execução manual das rotinas

Antes de iniciar um backup, confirmar que
o PostgreSQL está disponível.

```powershell
docker inspect --format '{{.State.Health.Status}}' controle-uniformes-postgres
```

Resultado esperado:

    healthy

### Primeira rotina

```powershell
Start-ScheduledTask -TaskName "CASABELLA - Backup PostgreSQL"
```

### Segunda rotina

```powershell
Start-ScheduledTask -TaskName "CASABELLA - Backup PostgreSQL Diario"
```

Preferencialmente, executar uma rotina por vez
e aguardar sua conclusão antes de iniciar outra.

O pg\_dump permite a geração de backups com
o banco em funcionamento.

Dependendo do volume de dados, poderá ocorrer
consumo adicional de processamento e armazenamento.

## 10. Verificação dos arquivos de backup

### Primeira rotina

Na raiz do projeto:

```powershell
Get-ChildItem ".\\backend\\backups" `
    -Filter "\*.dump" `
    -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 10 Name,Length,LastWriteTime
```

### Segunda rotina

```powershell
Get-ChildItem "C:\\Backups\\CASABELLA\\PostgreSQL" `
    -Filter "\*.dump" `
    -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 10 Name,Length,LastWriteTime
```

Verificar:

- Existência de arquivos recentes.
- Tamanho maior que zero.
- Data e horário de criação.
- Compatibilidade com os horários programados.
- Ausência de erros nos logs.

O tamanho do arquivo, isoladamente, não garante
a integridade ou a possibilidade de restauração.

## 11. Consulta aos logs

### Primeira rotina

```powershell
Get-ChildItem ".\\backend\\backups\\logs" -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 5 Name,LastWriteTime
```

### Segunda rotina

```powershell
Get-Content `
    "C:\\Backups\\CASABELLA\\Scripts\\backup-agendado.log" `
    -Tail 30 `
    -Encoding UTF8
```

Investigar registros de erro, interrupções
ou ausência de execuções nos horários previstos.

## 12. Validação de integridade

Os backups devem ser avaliados utilizando
as ferramentas oficiais do PostgreSQL.

O pg\_restore permite consultar o conteúdo
e restaurar arquivos no formato customizado.

A verificação da estrutura do arquivo é útil,
mas não substitui um teste real de restauração.

### Verificação opcional por SHA-256

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath "CAMINHO\_DO\_BACKUP.dump"
```

O caminho deve ser substituído pelo arquivo
selecionado para verificação.

O hash pode ser registrado antes e depois
da transferência para outro armazenamento.

Hashes iguais confirmam que o conteúdo do
arquivo não foi alterado durante a transferência.

## 13. Restauração em banco de testes

A restauração de validação deve utilizar
um banco separado do banco principal.

Nunca utilizar o banco de produção como
destino de um teste de restauração.

### Etapa 1 - Selecionar o backup

Na raiz do projeto:

```powershell
$backup = Get-ChildItem ".\\backend\\backups" `
    -Filter "\*.dump" `
    -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if (-not $backup) {
    throw "Nenhum backup encontrado."
}

$backup | Select-Object Name,FullName,Length
```

Confirmar que o arquivo selecionado corresponde
ao backup que deverá ser restaurado.

### Etapa 2 - Copiar o backup para o container

```powershell
docker cp $backup.FullName controle-uniformes-postgres:/tmp/casabella-restore-test.dump
```

Confirmar o sucesso antes de continuar.

### Etapa 3 - Consultar o conteúdo do backup

```powershell
docker exec controle-uniformes-postgres pg\_restore `
    --list /tmp/casabella-restore-test.dump
```

Verificar se o comando foi concluído sem erros.

### Etapa 4 - Criar banco de testes

Verificar previamente se o banco de testes
já existe.

```powershell
docker exec controle-uniformes-postgres psql `
    -U uniformes `
    -d postgres `
    -lqt
```

Caso o banco casabella\_restore\_test não exista:

```powershell
docker exec controle-uniformes-postgres createdb `
    -U uniformes `
    casabella\_restore\_test
```

Caso já exista, interromper o procedimento
e avaliar sua finalidade antes de continuar.

### Etapa 5 - Restaurar o backup

```powershell
docker exec controle-uniformes-postgres pg\_restore `
    -U uniformes `
    -d casabella\_restore\_test `
    --no-owner `
    --no-privileges `
    --exit-on-error `
    /tmp/casabella-restore-test.dump
```

Verificar imediatamente o código de saída:

```powershell
$LASTEXITCODE
```

Resultado esperado:

    0

Em caso de erro, interromper o procedimento
e investigar antes de executar novas ações.

### Etapa 6 - Validar as tabelas

```powershell
docker exec controle-uniformes-postgres psql `
    -U uniformes `
    -d casabella\_restore\_test `
    -c '\\dt'
```

Validar:

- Estrutura das tabelas.
- Quantidade de registros.
- Integridade dos relacionamentos.
- Histórico de movimentações.
- Informações financeiras.
- Colaboradores e produtos.

A comparação deve considerar a data do backup,
pois o banco principal pode ter recebido novos
registros após sua geração.

## 14. Histórico de restauração validada

Foi realizado um teste de restauração
utilizando um banco separado:

    casabella\_restore\_test

As quantidades de registros recuperados
foram comparadas com o banco original.

| Informação | Registros validados |
|---|---:|
| Colaboradores | 3 |
| Lojas | 3 |
| Produtos | 2 |
| Variantes | 7 |
| Movimentações | 22 |
| Transferências | 2 |

O teste confirmou a recuperação dos registros
avaliados naquele momento.

Essas quantidades correspondem aos dados
existentes durante o teste e não representam
necessariamente os valores atuais da plataforma.

## 15. Remoção do ambiente temporário

Somente após finalizar e registrar a validação,
avaliar a remoção do banco criado para testes.

Confirmar que o banco selecionado é:

    casabella\_restore\_test

A remoção deverá ser autorizada pelo
responsável pela manutenção.

```powershell
docker exec controle-uniformes-postgres dropdb `
    -U uniformes `
    casabella\_restore\_test
```

Remover o arquivo temporário do container:

```powershell
docker exec controle-uniformes-postgres rm -f `
    /tmp/casabella-restore-test.dump
```

Esses comandos removem exclusivamente os recursos
temporários indicados quando executados conforme
o procedimento documentado.

Nunca substituir o nome do banco de testes
pelo banco principal controle\_uniformes.

## 16. Recuperação do ambiente de produção

A recuperação do banco principal deve ser
realizada somente em caso de necessidade
confirmada e mediante autorização.

Procedimento geral:

1\. Comunicar os responsáveis pelo RH e TI.
2\. Registrar a ocorrência.
3\. Interromper novas movimentações na aplicação.
4\. Encerrar os serviços da CASABELLA com segurança.
5\. Preservar o banco atual sempre que possível.
6\. Selecionar o backup adequado.
7\. Validar o backup em banco separado.
8\. Verificar a compatibilidade com a aplicação.
9\. Planejar a substituição ou troca do banco.
10\. Restaurar os dados conforme plano autorizado.
11\. Validar migrations e estrutura.
12\. Reiniciar os serviços.
13\. Validar autenticação, estoque e relatórios.
14\. Registrar o resultado da recuperação.

A substituição do banco principal não deve
ser executada automaticamente.

O procedimento exato dependerá da natureza
da falha e da versão do backup selecionado.

## 17. Backup em armazenamento independente

Atualmente, as duas rotinas armazenam
os arquivos no mesmo computador.

Apesar de estarem em diretórios diferentes,
isso não protege adequadamente contra:

- Falha física do disco.
- Furto do equipamento.
- Incêndio.
- Exclusão acidental.
- Ataques de ransomware.
- Perda completa do computador.

A implantação de armazenamento independente
permanece pendente.

### Estratégia recomendada - Regra 3-2-1

- Manter pelo menos três cópias dos dados,
  incluindo os dados originais.
- Utilizar pelo menos dois tipos de armazenamento.
- Manter pelo menos uma cópia fora do ambiente
  principal.

Alternativas que podem ser avaliadas:

- NAS corporativo.
- Servidor de backup dedicado.
- Armazenamento externo criptografado.
- Serviço corporativo de armazenamento em nuvem.
- Armazenamento com proteção contra exclusão.

A solução deverá ser aprovada pela empresa
e adequada à sensibilidade dos dados do RH.

## 18. Segurança dos backups

Os arquivos de backup podem conter
dados pessoais e informações financeiras.

Medidas recomendadas:

- Restringir o acesso ao Departamento de TI.
- Utilizar armazenamento corporativo autorizado.
- Criptografar cópias externas.
- Proteger as credenciais de armazenamento.
- Controlar permissões de leitura e exclusão.
- Registrar operações de recuperação.
- Monitorar transferências.
- Respeitar as políticas de proteção de dados.
- Proteger os arquivos contra alterações indevidas.

Não enviar backups para contas pessoais
ou serviços externos não autorizados.

Não armazenar arquivos .dump no GitHub.

## 19. Objetivos de recuperação

### RPO - Recovery Point Objective

Representa a perda máxima de dados
aceitável após uma falha.

Com os horários atuais de 02:00 e 18:00,
o maior intervalo nominal entre backups
é de 16 horas.

Esse intervalo pressupõe que todas as
rotinas sejam executadas com sucesso.

O RPO oficial deverá ser definido com
os responsáveis pela operação.

### RTO - Recovery Time Objective

Representa o tempo máximo aceitável
para recuperar a operação.

O RTO oficial ainda não foi definido.

O tempo de 60 segundos registrado durante
a reinicialização dos serviços não representa
o tempo de recuperação completa do banco.

Um teste de recuperação integral deverá
ser realizado para estabelecer uma referência.

## 20. Outros componentes que devem ser preservados

Além do banco de dados, uma recuperação completa
da plataforma depende de:

- Código-fonte versionado no GitHub.
- Arquivos de ambiente protegidos.
- Configurações do IIS.
- Certificado HTTPS e procedimento de emissão.
- Configurações das tarefas agendadas.
- Scripts de backup externos ao repositório.
- Configuração do Docker Compose.
- Arquivos externos utilizados pela aplicação,
  quando aplicável.
- Documentação técnica.

O GitHub não substitui o backup do banco de dados.

## 21. Monitoramento recomendado

### Diariamente

- Conferir o resultado das tarefas.
- Verificar os arquivos gerados.
- Consultar registros de falha.

### Semanalmente

- Verificar o espaço em disco.
- Conferir a retenção dos arquivos.
- Verificar as cópias independentes,
  após sua implantação.

### Mensalmente

- Realizar teste de restauração conforme
  a política aprovada pela empresa.
- Avaliar o tempo de recuperação.
- Revisar as permissões de armazenamento.
- Registrar os resultados.

Essas frequências são propostas de manutenção
e não representam rotinas já automatizadas.

## 22. Procedimentos proibidos sem autorização

- Excluir o volume do PostgreSQL.
- Executar docker compose down -v.
- Executar prisma migrate reset em produção.
- Restaurar arquivos sobre o banco principal
  sem planejamento.
- Excluir todos os backups.
- Publicar credenciais em repositórios.
- Compartilhar dados do RH com terceiros.
- Utilizar backups de origem desconhecida.
- Alterar a retenção sem avaliação prévia.

## 23. Pendências

- Implantar armazenamento independente.
- Monitorar execuções nos horários programados.
- Preservar os scripts externos de backup.
- Definir oficialmente o RPO.
- Definir oficialmente o RTO.
- Testar recuperação completa em outro servidor.
- Avaliar criptografia dos backups.
- Implantar alertas de falhas.
- Definir política corporativa de retenção.

## 24. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH.
- Documento: Manual de backup e restauração.
- Versão: 1.0.
- Data: 17/12/2026.
- Responsável: Departamento de TI.
