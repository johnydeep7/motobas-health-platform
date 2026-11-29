# Organization-scope authorization test cases

These are required integration cases for the NestJS guard and service layer. They are not reported as executed.

| Actor membership | Route scope | Expected |
|---|---|---|
| OWNER, branchId null | Organization overview | Allow |
| MANAGER, branchId null | Organization overview | Allow |
| MANAGER, branchId A | Organization overview | Deny |
| MANAGER, branchId A | Branch A service creation | Allow |
| MANAGER, branchId A | Branch B service creation | Deny |
| RECEPTION, branchId A | Branch A service creation | Deny |
| OWNER in organization X | Organization Y | Deny |
| MANAGER branch A | Create doctor in branch B via route branchId | Deny |
| MANAGER branch A | Create doctor in branch A via route branchId | Allow |

Run these against a real PostgreSQL test database before enabling the management APIs in production.
