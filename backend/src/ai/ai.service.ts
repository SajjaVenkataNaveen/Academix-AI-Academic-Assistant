import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });
  }

  private isTransientError(error: unknown): boolean {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number(error.status)
        : undefined;

    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message.toLowerCase() : '';

    return (
      status === 429 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      name === 'AbortError' ||
      message.includes('timeout') ||
      message.includes('fetch failed')
    );
  }

  private async wait(milliseconds: number): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
  }

  async generateResponse(prompt: string): Promise<string> {
    const maxAttempts = 2;
    const primaryModel = process.env.GEMINI_MODEL ?? 'gemini-3.6-flash';
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim();
    const models = fallbackModel
      ? [...new Set([primaryModel, fallbackModel])]
      : [primaryModel];

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const model = models[Math.min(attempt - 1, models.length - 1)]!;

      try {
        const response = await this.ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            httpOptions: {
              timeout: 12_000,
            },
          },
        });

        return response.text?.trim() || 'I could not generate a response from the uploaded document.';
      } catch (error) {
        if (!this.isTransientError(error) || attempt === maxAttempts) {
          if (this.isTransientError(error)) {
            throw new ServiceUnavailableException(
              'The AI service is temporarily busy. Please try your question again in a moment.',
            );
          }

          throw error;
        }

        const delay = 500 * 2 ** (attempt - 1);
        this.logger.warn(`Gemini model ${model} failed temporarily; retrying in ${delay}ms (attempt ${attempt}/${maxAttempts}).`);
        await this.wait(delay);
      }
    }

    throw new ServiceUnavailableException('The AI service is temporarily unavailable. Please try again shortly.');
  }
}
