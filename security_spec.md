# Security Specification — Boletim Diário de Tráfego (BDT)

## 1. Data Invariants
1. **Identidade e Isolamento de PII**: Perfis em `/users/{userId}` armazenam apenas nome de exibição e setor. E-mail e dados privados ficam isolados em `/users/{userId}/private/{docId}`, acessíveis exclusivamente ao próprio titular autenticado e verificado.
2. **Propriedade Estrita do BDT**: Todo documento em `/bulletins/{bulletinId}` pertence exclusivamente a `ownerId == request.auth.uid`. Nenhum usuário pode listar, ler, criar, atualizar ou excluir boletins de terceiros.
3. **Integridade Relacional (Master Gate)**: Todo deslocamento em `/bulletins/{bulletinId}/trips/{tripId}` exige a existência do boletim pai com `ownerId == request.auth.uid` e `status == 'rascunho'` para criação, alteração ou exclusão.
4. **Bloqueio de Estado Terminal**: Após um boletim atingir `status == 'finalizado'`, nenhuma alteração subsequente é permitida no boletim nem nos seus deslocamentos vinculados.
5. **Integridade Temporal e Imutabilidade**: `createdAt` e `updatedAt` devem corresponder estritamente a `request.time`. `ownerId`, `bulletinId` e `createdAt` são imutáveis após a criação.
6. **Limites Volumétricos e Sem Campos Fantasma**: Todas as coleções exigem chaves exatas (`hasAll` + `hasOnly` na criação e `affectedKeys().hasOnly` na atualização), além de limites `.size()` em todas as strings e mapas.

## 2. "Dirty Dozen" Payloads (Vetores de Ataque)
1. **Identity Spoofing**: Criar `/bulletins/{id}` com `ownerId` diferente de `request.auth.uid` → `PERMISSION_DENIED`.
2. **Shadow Field Injection (Create)**: Criar `/bulletins/{id}` incluindo campo não autorizado `isVerified: true` → `PERMISSION_DENIED`.
3. **Shadow Field Injection (Update)**: Atualizar `/bulletins/{id}` incluindo campo fantasma `adminOverride: true` → `PERMISSION_DENIED`.
4. **Unverified Email Bypass**: Escrever documento com `request.auth.token.email_verified == false` → `PERMISSION_DENIED`.
5. **PII Leak (Read)**: Usuário B tenta `get` em `/users/{userA}/private/info` → `PERMISSION_DENIED`.
6. **Privilege Escalation on Profile**: Usuário tenta injetar `role: "admin"` em `/users/{uid}` → `PERMISSION_DENIED`.
7. **Orphaned Subcollection Write**: Criar deslocamento em `/bulletins/{inexistente}/trips/{tripId}` → `PERMISSION_DENIED`.
8. **Cross-Tenant Subcollection Hijack**: Usuário B tenta criar deslocamento dentro de `/bulletins/{bulletinDeA}/trips/{tripId}` → `PERMISSION_DENIED`.
9. **Terminal State Bypass**: Tentar editar `/bulletins/{id}` cujo `status` existente já é `'finalizado'` → `PERMISSION_DENIED`.
10. **Timestamp Spoofing**: Criar ou atualizar documento enviando `createdAt` ou `updatedAt` diferente de `request.time` → `PERMISSION_DENIED`.
11. **ID Poisoning**: Usar ID de documento > 128 caracteres ou com caracteres inválidos (`../../admin`) → `PERMISSION_DENIED`.
12. **Resource Exhaustion / Value Poisoning**: Enviar string `observations` > 1200 caracteres ou tipo inválido (boolean em `plate`) → `PERMISSION_DENIED`.
