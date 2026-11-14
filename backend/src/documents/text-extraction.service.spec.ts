import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'child_process';
import { tmpdir } from 'os';
import * as path from 'path';
import { TextExtractionService } from './text-extraction.service';

jest.mock('child_process', () => {
  const actual = jest.requireActual('child_process');
  const execFile = jest.fn();
  Object.defineProperty(execFile, require('util').promisify.custom, { value: execFile, configurable: true });
  return { ...actual, execFile };
});

describe('TextExtractionService', () => {
  const command = execFile as unknown as jest.Mock;
  const service = new TextExtractionService();
  const filePath = path.join(tmpdir(), 'academix-extraction-test.pdf');
  const previousBinPath = process.env.POPPLER_BIN_PATH;

  beforeEach(() => { command.mockReset(); process.env.POPPLER_BIN_PATH = path.join(tmpdir(), 'poppler bin'); });
  afterAll(() => {
    if (previousBinPath === undefined) delete process.env.POPPLER_BIN_PATH;
    else process.env.POPPLER_BIN_PATH = previousBinPath;
  });

  it('extracts short text PDFs using the configured executable directory', async () => {
    command.mockResolvedValueOnce({ stdout: 'Short PDF text' });
    await expect(service.extractText(filePath)).resolves.toBe('Short PDF text');
    expect(command).toHaveBeenCalledTimes(1);
    expect(command.mock.calls[0][0]).toBe(path.join(process.env.POPPLER_BIN_PATH!, process.platform === 'win32' ? 'pdftotext.exe' : 'pdftotext'));
    expect(command.mock.calls[0][2]).toEqual(expect.objectContaining({ windowsHide: true }));
  });

  it('reports missing Poppler with an actionable 503', async () => {
    command.mockRejectedValueOnce(Object.assign(new Error(), { code: 'ENOENT' }));
    await expect(service.extractText(filePath)).rejects.toThrow(ServiceUnavailableException);
  });

  it('rejects unreadable PDFs as 400 instead of attempting OCR', async () => {
    command.mockRejectedValueOnce(Object.assign(new Error(), { code: 1 }));
    await expect(service.extractText(filePath)).rejects.toThrow(BadRequestException);
    expect(command).toHaveBeenCalledTimes(1);
  });

  it('reports the missing rasterizer when an image-only PDF requires OCR', async () => {
    command.mockResolvedValueOnce({ stdout: '' }).mockRejectedValueOnce(Object.assign(new Error(), { code: 'ENOENT' }));
    await expect(service.extractText(filePath)).rejects.toThrow(ServiceUnavailableException);
    expect(command).toHaveBeenCalledTimes(2);
  });
});
