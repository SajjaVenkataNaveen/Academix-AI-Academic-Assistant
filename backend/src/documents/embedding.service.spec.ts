import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';
import { EmbeddingService } from './embedding.service';

const mockEmbedContent = jest.fn();
jest.mock('@google/genai', () => ({ GoogleGenAI: jest.fn().mockImplementation(() => ({ models: { embedContent: mockEmbedContent } })) }));

describe('EmbeddingService', () => {
  const service = new EmbeddingService();
  beforeEach(() => mockEmbedContent.mockReset());

  it('returns the finite embedding supplied by Gemini', async () => {
    mockEmbedContent.mockResolvedValueOnce({ embeddings: [{ values: [0.1, 0.2] }] });
    await expect(service.generateEmbedding('text')).resolves.toEqual([0.1, 0.2]);
  });

  it('turns Gemini quota failures into a useful 429 response', async () => {
    mockEmbedContent.mockRejectedValueOnce({ status: 429 });
    await expect(service.generateEmbedding('text')).rejects.toMatchObject({ status: 429 });
  });

  it('reports API access failures without leaking upstream details', async () => {
    mockEmbedContent.mockRejectedValueOnce({ status: 403, message: 'private upstream details' });
    await expect(service.generateEmbedding('text')).rejects.toThrow(ServiceUnavailableException);
  });

  it.each([{ values: [] }, { values: [NaN] }, { values: [Infinity] }])('rejects an invalid embedding $values', async ({ values }) => {
    mockEmbedContent.mockResolvedValueOnce({ embeddings: [{ values }] });
    await expect(service.generateEmbedding('text')).rejects.toThrow(BadGatewayException);
  });
});
