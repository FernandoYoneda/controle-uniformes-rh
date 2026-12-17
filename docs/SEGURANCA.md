# CASABELLA - Manual de Segurança

## 1. Objetivo

Documentar os mecanismos de segurança da plataforma
Controle de Uniformes RH da CASABELLA, incluindo
autenticação, autorização, proteção de dados,
comunicação e segurança da infraestrutura.

## 2. Princípios de segurança

A plataforma deve seguir os seguintes princípios:

- Confidencialidade das informações.
- Integridade dos dados.
- Disponibilidade dos serviços.
- Controle de acesso.
- Privilégio mínimo.
- Rastreabilidade das operações.
- Proteção dos dados pessoais.
- Separação entre os componentes da aplicação.

## 3. Arquitetura de segurança

    Computador autorizado
             |
         HTTPS 443
             |
         IIS / ARR
             |
    Frontend - 127.0.0.1:3101
             |
    Backend - 127.0.0.1:3102
             |
    PostgreSQL - 127.0.0.1:5436

O IIS é responsável pela disponibilização
da aplicação na rede corporativa.

Os serviços internos estão restritos
ao endereço de loopback.

## 4. Segurança das portas

| Serviço | Porta | Exposição |
|---|---|---|
| IIS HTTPS | 443 | Rede corporativa |
| Frontend Next.js | 3101 | Localhost |
| Backend NestJS | 3102 | Localhost |
| PostgreSQL | 5436 | Localhost |

As portas internas não devem ser disponibilizadas
diretamente aos computadores dos usuários.

### Verificação

```powershell
Get-NetTCPConnection `
    -LocalPort 3101,3102,5436 `
    -State Listen `
    -ErrorAction SilentlyContinue |
    Select-Object LocalAddress,LocalPort,State,OwningProcess
```

O frontend e backend devem apresentar
o endereço 127.0.0.1.

A publicação do PostgreSQL pelo Docker também
deve permanecer restrita ao localhost.

## 5. Segurança do backend

O backend utiliza NestJS com mecanismos
de validação e autenticação.

### Endereço de execução

Arquivo:

    backend/src/main.ts

Configuração:

```typescript
await app.listen(process.env.PORT ?? 3000, '127.0.0.1');
```

Essa configuração impede conexões diretas
ao backend por outras interfaces de rede.

### Validação das requisições

O backend utiliza ValidationPipe com:

- whitelist: true.
- forbidNonWhitelisted: true.
- transform: true.

Essas configurações auxiliam na validação
das informações recebidas pela API.

As regras de negócio e permissões devem
ser verificadas no backend, independentemente
das restrições existentes no frontend.

## 6. Autenticação

A plataforma utiliza autenticação baseada em JWT.

O processo de autenticação contempla:

- Identificação do usuário.
- Validação das credenciais.
- Emissão de token de autenticação.
- Controle de sessão.
- Verificação das permissões aplicáveis.

As senhas são armazenadas utilizando hash bcrypt.

Senhas não devem ser armazenadas em texto puro,
registradas em logs ou publicadas no GitHub.

## 7. Perfis de acesso

A plataforma possui dois perfis principais.

### Administrador

Responsável pelas operações administrativas,
gerenciamento de usuários e configurações
autorizadas da plataforma.

### Usuário RH

Responsável pelas operações relacionadas
ao controle de uniformes, conforme as
permissões implementadas.

O acesso deve ser concedido individualmente,
de acordo com a necessidade de cada colaborador.

Não utilizar contas administrativas compartilhadas
para atividades operacionais do RH.

## 8. Gerenciamento de usuários

Procedimentos recomendados:

- Criar contas individuais.
- Utilizar senhas fortes e exclusivas.
- Restringir privilégios administrativos.
- Revisar periodicamente os usuários ativos.
- Desativar acessos de colaboradores desligados.
- Atualizar permissões quando necessário.
- Investigar acessos indevidos.
- Preservar o histórico das operações.

A plataforma possui proteção contra a desativação
do último administrador ativo.

A autenticação multifator não foi validada
no ambiente atual e deverá ser avaliada
como melhoria futura.

## 9. Segurança das sessões

Em ambiente de produção, os cookies
de autenticação utilizam mecanismos
de proteção como:

- HttpOnly.
- Secure.
- SameSite Lax.

O atributo Secure restringe o envio
do cookie às conexões HTTPS, conforme
o comportamento do navegador.

HttpOnly reduz a exposição do cookie
a scripts executados no navegador.

Esses mecanismos não substituem outras
medidas de prevenção contra vulnerabilidades.

## 10. Validação da origem das requisições

Arquivo responsável:

    frontend/src/lib/same-origin.ts

O frontend valida a origem das requisições
quando o cabeçalho Origin está presente.

A configuração utiliza:

    UNIFORMES\_PUBLIC\_ORIGIN

Valor utilizado no ambiente atual:

```env
UNIFORMES\_PUBLIC\_ORIGIN=https://192.168.1.157
```

A configuração considera o endereço público
utilizado pelo usuário e a comunicação
por meio do proxy reverso.

Requisições sem o cabeçalho Origin são aceitas
por essa função na implementação atual.

Essa validação não deve ser considerada
uma proteção completa contra todos os
tipos de ataques CSRF.

Testes adicionais de segurança são recomendados.

## 11. HTTPS

A comunicação entre os computadores
autorizados e o IIS utiliza HTTPS.

Endereço atual:

    https://192.168.1.157

O HTTPS protege as informações em trânsito
entre o navegador e o IIS quando o certificado
é corretamente validado.

A comunicação entre IIS, frontend, backend
e PostgreSQL ocorre localmente no equipamento.

## 12. Certificado digital

Na implantação original foi utilizado
um certificado autoassinado.

### Características

| Propriedade | Valor |
|---|---|
| Nome | CASABELLA-Uniformes |
| Endereço SAN | 192.168.1.157 |
| Algoritmo | RSA 2048 |
| Assinatura | SHA-256 |
| Validade | 16/12/2028 |
| Tipo | Autoassinado |

Impressão digital do certificado original:

    CAE3FC7F3B33D4BFAA6BBE0F87D79F8F08EE32A7

O certificado público foi exportado para:

    C:\\inetpub\\CASABELLA-Uniformes.cer

A chave privada permanece protegida
no computador de hospedagem.

Não compartilhar a chave privada.

## 13. Verificação do certificado

No computador de hospedagem:

```powershell
Get-ChildItem Cert:\\LocalMachine\\My |
    Where-Object {
        $\_.Subject -like "\*CASABELLA-Uniformes\*"
    } |
    Select-Object Subject,Thumbprint,NotBefore,NotAfter
```

Verificar:

- Data de validade.
- Identificação do certificado.
- Impressão digital.
- Correspondência com o binding HTTPS.
- Correspondência com o endereço utilizado.

A impressão digital documentada deverá ser
atualizada caso o certificado seja substituído.

## 14. Instalação do certificado nos clientes

A instalação deverá ser realizada somente
em computadores corporativos autorizados.

Procedimento:

1\. Obter o certificado público por meio confiável.
2\. Confirmar sua impressão digital por um canal
   independente e autorizado.
3\. Verificar a identificação e validade.
4\. Instalar na unidade de armazenamento de
   certificados apropriada.
5\. Validar o acesso HTTPS.
6\. Confirmar a ausência de alertas do navegador.

A inclusão de certificados no repositório
de autoridades raiz confiáveis deve ser
autorizada pelo Departamento de TI.

Preferencialmente, utilizar uma autoridade
certificadora corporativa para distribuir
certificados confiáveis.

Nunca orientar usuários a ignorar
alertas de segurança do navegador.

A instalação e validação em outro computador
ainda não foram concluídas.

## 15. Segurança do IIS

O IIS utiliza URL Rewrite e ARR
para encaminhar as requisições ao frontend.

### Configuração atual

- Site: CASABELLA-Uniformes.
- Protocolo: HTTPS.
- Porta: 443.
- Destino: http://127.0.0.1:3101.
- Preservação do cabeçalho Host.

O proxy não deve encaminhar requisições
diretamente ao PostgreSQL.

A configuração global do ARR deve ser
avaliada antes de alterações em servidores
que hospedam outros sistemas.

## 16. Firewall e segurança da rede

Recomendações:

- Manter o firewall do Windows habilitado.
- Restringir o acesso HTTPS às redes autorizadas.
- Não publicar as portas internas.
- Não redirecionar portas para a internet.
- Utilizar redes corporativas autorizadas.
- Solicitar reserva DHCP.
- Avaliar a adoção de DNS interno.
- Revisar periodicamente as regras de firewall.

O acesso em outro computador ainda precisa
ser validado antes da liberação definitiva.

Não desabilitar o firewall para resolver
problemas de conectividade.

Alterações na infraestrutura de rede devem
ser autorizadas pelo responsável.

## 17. Segurança do PostgreSQL

O PostgreSQL é executado em container Docker.

Medidas atualmente configuradas:

- Publicação da porta no localhost.
- Autenticação por credenciais.
- Persistência por volume Docker.
- Comunicação por meio do Prisma.
- Rotinas de backup.
- Verificação de disponibilidade.

Melhorias recomendadas:

- Revisar privilégios do usuário PostgreSQL.
- Aplicar o princípio do menor privilégio.
- Avaliar a rotação das credenciais.
- Monitorar tentativas de acesso indevido.
- Manter versões de segurança atualizadas.
- Proteger os volumes e arquivos de backup.

A aplicação não deve utilizar credenciais
administrativas desnecessárias.

## 18. Variáveis de ambiente

Os arquivos de configuração local incluem:

    .env
    backend/.env
    frontend/.env.local

Esses arquivos podem conter configurações
sensíveis e não devem ser publicados.

Exemplos de informações protegidas:

- Senha do PostgreSQL.
- DATABASE\_URL.
- Segredo JWT.
- Credenciais de serviços.
- Configurações específicas do ambiente.

Os arquivos devem possuir permissões
adequadas no sistema operacional.

Uma eventual exposição de credenciais exige
avaliação do incidente e substituição
dos segredos comprometidos.

## 19. Segurança do GitHub

Repositório:

    FernandoYoneda/controle-uniformes-rh

Branch principal:

    main

Recomendações:

- Manter acesso restrito aos autorizados.
- Utilizar autenticação multifator no GitHub.
- Revisar alterações antes da publicação.
- Não publicar credenciais.
- Não publicar backups do PostgreSQL.
- Não publicar dados pessoais.
- Não publicar chaves privadas.
- Revisar as configurações do .gitignore.
- Avaliar a proteção da branch principal.

A configuração de visibilidade e proteção
do repositório deverá ser revisada.

O .gitignore não remove informações sensíveis
que já tenham sido incluídas no histórico do Git.

## 20. Segurança dos backups

Os backups contêm informações do banco
de dados e podem incluir dados pessoais.

Medidas recomendadas:

- Restringir o acesso aos arquivos.
- Utilizar armazenamento corporativo.
- Criptografar cópias externas.
- Proteger contra exclusão indevida.
- Registrar as operações de restauração.
- Validar periodicamente a recuperação.
- Não compartilhar arquivos sem autorização.
- Não utilizar contas pessoais de armazenamento.

Atualmente, os backups permanecem no mesmo
equipamento que hospeda a aplicação.

O armazenamento independente e a avaliação
da criptografia dos backups permanecem pendentes.

## 21. Proteção dos dados pessoais

A plataforma processa informações de
colaboradores relacionadas às atividades do RH.

O tratamento dessas informações deverá
observar a LGPD e as políticas internas
da empresa.

Diretrizes recomendadas:

- Coletar somente informações necessárias.
- Restringir acesso aos dados pessoais.
- Utilizar os dados para finalidades autorizadas.
- Proteger informações contra acessos indevidos.
- Definir políticas de retenção.
- Controlar a exportação de relatórios.
- Proteger comprovantes gerados em PDF.
- Proteger planilhas exportadas em Excel.
- Registrar e investigar incidentes.
- Avaliar solicitações relacionadas aos dados.

A conformidade legal deve ser avaliada
pelos responsáveis da empresa.

A existência de mecanismos técnicos de
segurança não garante, isoladamente,
conformidade integral com a LGPD.

## 22. Segurança dos relatórios e comprovantes

Os documentos gerados pela plataforma
podem conter dados pessoais e financeiros.

Cuidados:

- Compartilhar somente com pessoas autorizadas.
- Utilizar diretórios corporativos protegidos.
- Evitar armazenamento em computadores pessoais.
- Não encaminhar relatórios por canais
  não autorizados.
- Avaliar a necessidade de retenção dos arquivos.
- Excluir cópias conforme a política da empresa.
- Proteger comprovantes físicos assinados.

As informações exportadas deixam de depender
exclusivamente das permissões da aplicação.

## 23. Logs e rastreabilidade

Arquivos de logs operacionais:

    logs/backend.log
    logs/frontend.log
    logs/restart.log

Os logs permitem investigar falhas
de inicialização e execução dos serviços.

As movimentações da aplicação também possuem
registros históricos implementados.

Os logs operacionais não representam
necessariamente uma trilha de auditoria
completa ou imutável.

Recomendações:

- Restringir acesso aos logs.
- Não registrar senhas.
- Não registrar tokens de autenticação.
- Evitar exposição de dados pessoais.
- Implementar rotação automática.
- Definir política de retenção.
- Avaliar registros de eventos de segurança.
- Registrar intervenções administrativas.

## 24. Segurança das tarefas agendadas

Tarefas principais:

- CASABELLA - Docker Desktop.
- CASABELLA - Backend.
- CASABELLA - Frontend.

Os serviços utilizam a conta Windows
responsável pela hospedagem.

As tarefas de inicialização da aplicação
foram configuradas com nível de execução limitado.

Os scripts PowerShell devem ser protegidos
contra alterações por pessoas não autorizadas.

O parâmetro ExecutionPolicy Bypass utilizado
pelas tarefas não representa uma autorização
para executar scripts de origem desconhecida.

A inicialização independente do login
do usuário permanece pendente.

## 25. Segurança do computador de hospedagem

Recomendações:

- Utilizar sistema operacional com suporte ativo.
- Manter atualizações de segurança.
- Manter antivírus corporativo habilitado.
- Restringir acesso administrativo.
- Avaliar criptografia do disco.
- Proteger fisicamente o equipamento.
- Bloquear a sessão quando não estiver em uso.
- Utilizar senhas fortes.
- Monitorar o espaço disponível.
- Evitar instalação de softwares desnecessários.
- Avaliar a implantação em servidor dedicado.

A criptografia do disco e as políticas
corporativas de proteção do equipamento
ainda precisam ser verificadas.

## 26. Resposta a incidentes

Em caso de suspeita de comprometimento:

1\. Registrar a ocorrência.
2\. Comunicar o responsável de TI.
3\. Avaliar os sistemas e dados afetados.
4\. Preservar logs e evidências.
5\. Conter o acesso indevido.
6\. Avaliar credenciais comprometidas.
7\. Aplicar as correções autorizadas.
8\. Verificar a integridade dos dados.
9\. Recuperar a operação com segurança.
10\. Registrar as medidas adotadas.
11\. Avaliar obrigações legais aplicáveis
    com os responsáveis da empresa.

Não excluir evidências antes da investigação.

## 27. Histórico de melhorias de segurança

### HTTPS e autenticação

Commit:

    a930f0c

Correção da inicialização em produção
e autenticação HTTPS por meio do IIS.

### Restrição do backend

Commit:

    8f46b59

Restrição da porta 3102 ao localhost.

A configuração foi validada após
a remoção do processo antigo.

### Reinicialização segura

Commit:

    af910c0

Implementação do procedimento de
reinicialização controlada dos serviços.

O procedimento foi testado em 17/12/2026.

## 28. Controles de segurança validados

- HTTPS no computador de hospedagem.
- Autenticação na aplicação.
- Controle de permissões testado.
- Restrição do frontend ao localhost.
- Restrição do backend ao localhost.
- Publicação local da porta do PostgreSQL.
- Validação de dados no backend.
- Inicialização automática após login.
- Reinicialização controlada dos serviços.
- Backup e restauração em banco separado.
- Funcionamento do dashboard após alterações.

Esses testes não representam uma auditoria
completa de segurança da aplicação.

## 29. Melhorias e validações pendentes

- Testar o acesso HTTPS em outro computador.
- Distribuir o certificado de forma autorizada.
- Reservar o endereço IP.
- Avaliar certificado de autoridade confiável.
- Revisar regras do firewall.
- Implantar backup independente.
- Avaliar criptografia dos backups.
- Verificar criptografia do disco.
- Implantar rotação automática dos logs.
- Monitorar dependências vulneráveis.
- Avaliar autenticação multifator.
- Revisar políticas de retenção de dados.
- Realizar testes adicionais de segurança.
- Avaliar a conformidade com a LGPD.
- Avaliar a implantação em servidor definitivo.

## 30. Controle do documento

- Plataforma: CASABELLA - Controle de Uniformes RH.
- Documento: Manual de segurança.
- Versão: 1.0.
- Data: 17/12/2026.
- Responsável: Departamento de TI.
