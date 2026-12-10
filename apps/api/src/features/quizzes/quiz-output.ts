import { z } from 'zod';

export const QuizOutput = z.object({
  questions: z
    .array(
      z.object({
        prompt: z.string().min(1).max(500),
        options: z.array(z.string().min(1).max(200)).length(4),
        answerIndex: z.int().min(0).max(3),
        explanation: z.string().min(1).max(500),
      }),
    )
    .min(3)
    .max(5),
});

export type QuizOutput = z.output<typeof QuizOutput>;
