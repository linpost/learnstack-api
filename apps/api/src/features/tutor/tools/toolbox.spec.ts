import { Types } from 'mongoose';
import { z } from 'zod';
import { Role } from '~/features/users/role.js';
import { NotFoundError } from '~/platform/errors/domain-errors.js';
import type { LlmToolCall } from '~/platform/llm/llm.types.js';
import { Toolbox } from './toolbox.js';
import { defineTool, type TutorToolContext } from './tutor-tool.js';

const context: TutorToolContext = {
  actor: {
    userId: new Types.ObjectId(),
    orgId: new Types.ObjectId(),
    role: Role.LEARNER,
  },
  lessonId: new Types.ObjectId(),
  courseId: new Types.ObjectId(),
};

function toolbox(run: (args: { word: string }) => Promise<unknown>): Toolbox {
  const echo = defineTool({
    name: 'echo',
    description: 'Echo a word',
    parameters: z.object({ word: z.string().min(1) }),
    run,
  });
  return new Toolbox([echo], context);
}

const call = (name: string, args: unknown): LlmToolCall => ({
  id: 'call-1',
  name,
  arguments: args,
});

describe('Toolbox', () => {
  it('runs the tool with validated arguments and returns its result as JSON', async () => {
    const run = vi.fn((args: { word: string }) =>
      Promise.resolve({ echoed: args.word }),
    );

    const outcome = await toolbox(run).run(
      call('echo', { word: 'hi', extra: 1 }),
    );

    expect(run).toHaveBeenCalledWith({ word: 'hi' }, context);
    expect(outcome).toEqual({ ok: true, content: '{"echoed":"hi"}' });
  });

  it('reports invalid arguments as BAD_USER_INPUT without running the tool', async () => {
    const run = vi.fn(() => Promise.resolve({}));

    const outcome = await toolbox(run).run(call('echo', { word: '' }));

    expect(run).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ ok: false, error: 'BAD_USER_INPUT' });
    expect(JSON.parse(outcome.content)).toMatchObject({
      error: 'BAD_USER_INPUT',
    });
  });

  it('reports an unknown tool', async () => {
    const outcome = await toolbox(() => Promise.resolve({})).run(
      call('drop_database', {}),
    );

    expect(outcome).toMatchObject({ ok: false, error: 'UNKNOWN_TOOL' });
  });

  it('turns domain errors into a result the model can read', async () => {
    const outcome = await toolbox(() =>
      Promise.reject(new NotFoundError('Lesson not found')),
    ).run(call('echo', { word: 'hi' }));

    expect(outcome).toEqual({
      ok: false,
      error: 'NOT_FOUND',
      content: '{"error":"NOT_FOUND","message":"Lesson not found"}',
    });
  });

  it('lets unexpected errors fail the stream', async () => {
    const failing = toolbox(() => Promise.reject(new Error('connection lost')));

    await expect(failing.run(call('echo', { word: 'hi' }))).rejects.toThrow(
      'connection lost',
    );
  });
});
