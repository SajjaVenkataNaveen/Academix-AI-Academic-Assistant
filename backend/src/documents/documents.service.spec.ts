/// <reference types="multer" />

import { Test, TestingModule } from '@nestjs/testing';
import { DocumentsService } from './documents.service';
import { PrismaService } from '../prisma.service';
import { TextExtractionService } from './text-extraction.service';
import { ChunkingService } from './chunking.service';
import { EmbeddingService } from './embedding.service';
import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';

jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return { ...actual, promises: { ...actual.promises, unlink: jest.fn().mockResolvedValue(undefined) } };
});

describe('DocumentsService', () => {
  let service: DocumentsService;
  const prisma = { document: { create: jest.fn() } };
  const extraction = { extractText: jest.fn() };
  const chunking = { createChunks: jest.fn() };
  const embeddings = { generateEmbedding: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: TextExtractionService, useValue: extraction },
        { provide: ChunkingService, useValue: chunking },
        { provide: EmbeddingService, useValue: embeddings },
      ],
    }).compile();

    service = module.get<DocumentsService>(DocumentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const file = { path: 'uploads/test-pdf', filename: 'test-pdf', originalname: 'test.pdf', mimetype: 'application/pdf', size: 100 } as Express.Multer.File;

  it('cleans up failed extraction and does not save a document', async () => {
    extraction.extractText.mockRejectedValueOnce(new ServiceUnavailableException('Poppler missing'));
    await expect(service.uploadDocument(file)).rejects.toThrow(ServiceUnavailableException);
    expect(prisma.document.create).not.toHaveBeenCalled();
    expect(fs.unlink).toHaveBeenCalledWith(file.path);
  });

  it('does not persist partial indexing when a later embedding fails', async () => {
    extraction.extractText.mockResolvedValueOnce('PDF text');
    chunking.createChunks.mockReturnValueOnce(['first', 'second']);
    embeddings.generateEmbedding.mockResolvedValueOnce([1, 2]).mockRejectedValueOnce(new BadGatewayException());
    await expect(service.uploadDocument(file)).rejects.toThrow(BadGatewayException);
    expect(prisma.document.create).not.toHaveBeenCalled();
    expect(fs.unlink).toHaveBeenCalledWith(file.path);
  });

  it('saves the document and every embedding in one atomic nested create', async () => {
    extraction.extractText.mockResolvedValueOnce('PDF text');
    chunking.createChunks.mockReturnValueOnce(['first', 'second']);
    embeddings.generateEmbedding.mockResolvedValueOnce([1, 2]).mockResolvedValueOnce([3, 4]);
    prisma.document.create.mockResolvedValueOnce({ id: 'document-id', chunks: [] });
    const result = await service.uploadDocument(file);
    expect(result.document.id).toBe('document-id');
    expect(prisma.document.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ chunks: { create: [
        { content: 'first', chunkIndex: 0, embedding: [1, 2] },
        { content: 'second', chunkIndex: 1, embedding: [3, 4] },
      ] } }),
    }));
    expect(fs.unlink).not.toHaveBeenCalled();
  });
});
