import { IsIn, IsNotEmpty } from 'class-validator';
import { SELF_ASSIGNABLE_ROLES, type SelfAssignableRole } from './sync-user.dto.js';

export class UpdateRoleDto {
  @IsIn(SELF_ASSIGNABLE_ROLES)
  @IsNotEmpty()
  role: SelfAssignableRole;
}
