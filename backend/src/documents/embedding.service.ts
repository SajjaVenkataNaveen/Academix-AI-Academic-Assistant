import { BadGatewayException, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class EmbeddingService {
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });
  }

  async generateEmbedding(text: string): Promise<number[]> {
    let response;
    try {
      response = await this.ai.models.embedContent({
        model: 'gemini-embedding-001',
        contents: text,
      });
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 429) {
        throw new HttpException('The AI service quota or rate limit was reached. Check Gemini quota and try again later.', 429);
      }
      if (status === 400 || status === 401 || status === 403) {
        throw new ServiceUnavailableException('The AI service could not authenticate this request. Check the backend Gemini API key and access settings.');
      }
      throw new BadGatewayException('The AI service could not index this document. Please try again later.');
    }

    const values = response.embeddings?.[0]?.values;
    if (!values?.length || values.some((value) => !Number.isFinite(value))) {
      throw new BadGatewayException('The AI service returned an invalid document embedding. Please try again.');
    }
    return values;
  }
}
