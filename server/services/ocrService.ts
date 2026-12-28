import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

export interface OCRResult {
  text: string;
  confidence: number;
  wordCount: number;
}

export class OCRService {
  /**
   * Standard grayscale normalization with EXIF auto-rotation and lossless PNG encoding
   */
  public async preprocessImage(buffer: Buffer): Promise<Buffer> {
    try {
      const oriented = sharp(buffer).rotate();
      const metadata = await oriented.metadata();
      const currentWidth = metadata.width || 800;

      let pipeline = sharp(buffer).rotate();
      if (currentWidth < 2000) {
        pipeline = pipeline.resize({
          width: 2000,
          fit: 'inside',
          withoutEnlargement: false,
        });
      } else if (currentWidth > 3200) {
        pipeline = pipeline.resize({
          width: 2800,
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      return await pipeline
        .grayscale()
        .normalize()
        .sharpen({ sigma: 1.0, m1: 0.5, m2: 2.0 })
        .png()
        .toBuffer();
    } catch (err) {
      console.warn('[OCRService] Standard preprocessing failed, proceeding with original buffer:', err);
      return buffer;
    }
  }

  /**
   * High-contrast adaptive pass for shadowed, uneven lighting, or faint handwritten prescriptions
   */
  public async preprocessHighContrastImage(buffer: Buffer): Promise<Buffer> {
    try {
      const oriented = sharp(buffer).rotate();
      const metadata = await oriented.metadata();
      const currentWidth = metadata.width || 800;

      let pipeline = sharp(buffer).rotate();
      if (currentWidth < 2000) {
        pipeline = pipeline.resize({
          width: 2000,
          fit: 'inside',
          withoutEnlargement: false,
        });
      } else if (currentWidth > 3200) {
        pipeline = pipeline.resize({
          width: 2800,
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      return await pipeline
        .grayscale()
        .median(1)
        .linear(1.3, -24)
        .normalize()
        .sharpen({ sigma: 1.3, m1: 0.8, m2: 2.5 })
        .png()
        .toBuffer();
    } catch {
      return buffer;
    }
  }

  /**
   * Auto-orient (EXIF) and gently optimize image for multimodal AI vision without distorting ink colors.
   */
  public async prepareVisionImage(
    buffer: Buffer,
    mimetype: string
  ): Promise<{ buffer: Buffer; mimetype: string }> {
    try {
      const base = sharp(buffer)
        .rotate()
        .resize({
          width: 2048,
          height: 2048,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .normalize({ lower: 1, upper: 99 });

      if (mimetype === 'image/png') {
        return { buffer: await base.png({ compressionLevel: 6 }).toBuffer(), mimetype: 'image/png' };
      }
      if (mimetype === 'image/webp') {
        return { buffer: await base.webp({ quality: 90 }).toBuffer(), mimetype: 'image/webp' };
      }
      return { buffer: await base.jpeg({ quality: 92, mozjpeg: true }).toBuffer(), mimetype: 'image/jpeg' };
    } catch {
      return { buffer, mimetype };
    }
  }

  /**
   * Perform multi-pass optical character recognition on an image buffer or path.
   * Never artificially inflates Tesseract's reported confidence score.
   */
  public async recognizeImage(imageSource: Buffer | string): Promise<OCRResult> {
    if (Buffer.isBuffer(imageSource)) {
      if (imageSource.slice(0, 5).toString('ascii') === '%PDF-') {
        throw new Error('Raw PDF bytes cannot be passed directly to image OCR. Must extract image pages first.');
      }
    }

    let worker: any = null;
    try {
      const localTrainedData = path.join(process.cwd(), 'eng.traineddata');
      const workerOptions: Record<string, any> = {};
      if (process.env.VERCEL) {
        workerOptions.cachePath = '/tmp';
      }
      if (fs.existsSync(localTrainedData)) {
        workerOptions.langPath = process.cwd();
        workerOptions.gzip = false;
      }
      worker = Object.keys(workerOptions).length > 0
        ? await createWorker('eng', 1, workerOptions)
        : await createWorker('eng');
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.,:-/()&%+#\'*[]~° \n\t',
        preserve_interword_spaces: '1',
      });

      const primarySource = Buffer.isBuffer(imageSource)
        ? await this.preprocessImage(imageSource)
        : imageSource;

      const primaryRet = await worker.recognize(primarySource);
      let best: OCRResult = {
        text: primaryRet.data.text ? primaryRet.data.text.trim() : '',
        confidence: Math.max(0, Math.min(100, Number(primaryRet.data.confidence || 0))),
        wordCount: primaryRet.data.words ? primaryRet.data.words.length : 0,
      };

      // If primary OCR pass has sparse text or low confidence, run contrast-boosted pass & keep better real result
      if (Buffer.isBuffer(imageSource) && (best.text.length < 40 || best.confidence < 68)) {
        const boostSource = await this.preprocessHighContrastImage(imageSource);
        const boostRet = await worker.recognize(boostSource);
        const candidate: OCRResult = {
          text: boostRet.data.text ? boostRet.data.text.trim() : '',
          confidence: Math.max(0, Math.min(100, Number(boostRet.data.confidence || 0))),
          wordCount: boostRet.data.words ? boostRet.data.words.length : 0,
        };

        const bestScore = best.wordCount * Math.max(best.confidence, 1) + best.text.length * 0.5;
        const candScore = candidate.wordCount * Math.max(candidate.confidence, 1) + candidate.text.length * 0.5;
        if (candScore > bestScore && candidate.text.length > 0) {
          best = candidate;
        }
      }

      return best;
    } catch (error: any) {
      console.warn('[OCRService] OCR processing warning:', error?.message || error);
      return {
        text: '',
        confidence: 0,
        wordCount: 0,
      };
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch {}
      }
    }
  }
}

export const ocrService = new OCRService();
