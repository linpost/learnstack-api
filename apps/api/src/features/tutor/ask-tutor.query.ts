import { IsString, Matches, MaxLength } from 'class-validator';

export const MAX_QUESTION_LENGTH = 1000;

export class AskTutorQuery {
  @IsString()
  @Matches(/\S/, { message: 'q must not be blank' })
  @MaxLength(MAX_QUESTION_LENGTH)
  q!: string;
}
