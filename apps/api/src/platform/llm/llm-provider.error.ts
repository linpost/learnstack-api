export class LlmProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    detail: string,
  ) {
    super(`${provider} responded with HTTP ${status}: ${detail}`);
  }
}
