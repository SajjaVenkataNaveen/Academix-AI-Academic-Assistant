import { BadRequestException, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { createWorker } from 'tesseract.js';

const execFileAsync = promisify(execFile);
const commandOptions = { timeout: 60000, maxBuffer: 20 * 1024 * 1024, windowsHide: true };

@Injectable()
export class TextExtractionService {
  private executable(name: string): string {
    const binDirectory = process.env.POPPLER_BIN_PATH?.trim();
    const filename = process.platform === 'win32' ? `${name}.exe` : name;
    return binDirectory ? path.join(path.resolve(binDirectory), filename) : name;
  }

  async extractText(filePath: string): Promise<string> {
    const absolutePath = path.resolve(filePath);
    let tempDir: string | undefined;
    try {
      try {
        const { stdout } = await execFileAsync(this.executable('pdftotext'), [
          '-layout', absolutePath, '-',
        ], commandOptions);
        // Short text PDFs are valid too; OCR is needed only for image-only PDFs.
        if (stdout.trim()) return stdout.trim();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new ServiceUnavailableException('PDF processing tools are unavailable. Install Poppler and configure POPPLER_BIN_PATH, then restart the backend.');
        }
        throw new BadRequestException('This PDF could not be read. Check that it is valid and not password-protected.');
      }

      tempDir = fs.mkdtempSync(path.join(path.dirname(absolutePath), 'ocr-'));
      try {
        await execFileAsync(this.executable('pdftoppm'), [
          '-png', '-r', '200', absolutePath, path.join(tempDir, 'page'),
        ], commandOptions);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new ServiceUnavailableException('Scanned PDF processing requires Poppler pdftoppm. Configure POPPLER_BIN_PATH, then restart the backend.');
        }
        throw new BadRequestException('The PDF pages could not be read for text recognition.');
      }

      const imageFiles = fs.readdirSync(tempDir)
        .filter((file) => file.endsWith('.png'))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!imageFiles.length) throw new BadRequestException('This PDF contains no readable pages.');

      const langPath = process.env.TESSERACT_LANG_PATH?.trim();
      const worker = await createWorker('eng', undefined, langPath
        ? { langPath, gzip: false, cacheMethod: 'none' }
        : undefined);
      try {
        const pages: string[] = [];
        for (const imageFile of imageFiles) {
          const result = await worker.recognize(path.join(tempDir, imageFile));
          if (result.data.text.trim()) pages.push(result.data.text.trim());
        }
        return pages.join('\n\n');
      } finally {
        await worker.terminate();
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('PDF text recognition is unavailable. Check the backend OCR setup and try again.');
    } finally {
      // mkdtemp creates this directory directly beside the uploaded file.
      if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}
