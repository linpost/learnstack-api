const DONE = '[DONE]';

export async function* sseData(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<string> {
  let buffer = '';
  for await (const text of body.pipeThrough(new TextDecoderStream())) {
    buffer += text;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice('data:'.length).trim();
      if (data === DONE) return;
      if (data) yield data;
    }
  }
}
