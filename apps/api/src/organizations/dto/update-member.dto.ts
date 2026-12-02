import { IsIn } from 'class-validator';

/** REVOKED suspends the person's access and signs them out; ACTIVE gives it back. */
export class UpdateMemberDto {
  @IsIn(['ACTIVE', 'REVOKED']) status!: 'ACTIVE' | 'REVOKED';
}
