import { IsBoolean } from "class-validator";

export class SetAuthorityConsentDto {
  @IsBoolean()
  consent!: boolean;
}
