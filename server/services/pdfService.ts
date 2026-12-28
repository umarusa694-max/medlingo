import pdfParse from 'pdf-parse';
import sharp from 'sharp';
import { ocrService } from './ocrService.js';

export interface PDFProcessResult {
  text: string;
  confidence: number;
  isScannedPdf: boolean;
  pageCount: number;
  embeddedImages: Buffer[];
}

export class PDFService {
  /**
   * Process a PDF document: extracts selectable digital text or extracts & OCRs scanned embedded page images.
   * Also returns validated embedded page images so Multimodal Vision AI can cross-check scanned PDFs directly.
   */
  public async extractTextFromPDF(pdfBuffer: Buffer): Promise<PDFProcessResult> {
    try {
      let selectableText = '';
      let pageCount = 1;

      try {
        const pdfData = await pdfParse(pdfBuffer);
        selectableText = pdfData.text ? pdfData.text.trim() : '';
        pageCount = pdfData.numpages || 1;
      } catch (parseErr) {
        console.warn('[PDFService] pdf-parse failed to extract text layer:', parseErr);
      }

      const embeddedImages = await this.extractValidEmbeddedImagesFromPdf(pdfBuffer);

      if (selectableText.length > 20) {
        console.log(`[PDFService] Extracted ${selectableText.length} characters of selectable digital text from PDF (${pageCount} page(s)).`);
        return {
          text: selectableText,
          confidence: 95,
          isScannedPdf: false,
          pageCount,
          embeddedImages,
        };
      }

      if (embeddedImages.length > 0) {
        console.log(`[PDFService] Found ${embeddedImages.length} embedded scanned image(s) in PDF. Running OCR...`);
        let combinedOcrText = '';
        let totalConfidence = 0;
        let successfulPages = 0;

        for (let i = 0; i < Math.min(embeddedImages.length, 5); i++) {
          try {
            const ocrResult = await ocrService.recognizeImage(embeddedImages[i]);
            if (ocrResult.text) {
              combinedOcrText += (combinedOcrText ? '\n\n' : '') + ocrResult.text;
              totalConfidence += ocrResult.confidence;
              successfulPages++;
            }
          } catch (pageOcrErr) {
            console.warn(`[PDFService] OCR on PDF embedded page image ${i + 1} failed:`, pageOcrErr);
          }
        }

        const avgConfidence = successfulPages > 0 ? Math.round(totalConfidence / successfulPages) : 0;
        const mergedText = combinedOcrText.trim() || selectableText;
        return {
          text: mergedText,
          confidence: mergedText ? avgConfidence : 0,
          isScannedPdf: true,
          pageCount: Math.max(pageCount, embeddedImages.length),
          embeddedImages,
        };
      }

      if (selectableText.length > 0) {
        return {
          text: selectableText,
          confidence: 55,
          isScannedPdf: true,
          pageCount,
          embeddedImages: [],
        };
      }

      return {
        text: '',
        confidence: 0,
        isScannedPdf: true,
        pageCount,
        embeddedImages: [],
      };
    } catch (err: any) {
      console.error('[PDFService] PDF extraction error:', err);
      throw new Error(`Failed to parse PDF document: ${err?.message || 'Invalid or corrupted PDF'}`);
    }
  }

  /**
   * Extracts embedded JPEG/PNG image streams within a PDF buffer and validates dimensions via sharp.
   */
  private async extractValidEmbeddedImagesFromPdf(buffer: Buffer): Promise<Buffer[]> {
    const candidates: Buffer[] = [];
    const soi = Buffer.from([0xff, 0xd8, 0xff]);
    const eoi = Buffer.from([0xff, 0xd9]);
    let startIdx = 0;

    while (startIdx < buffer.length) {
      const foundStart = buffer.indexOf(soi, startIdx);
      if (foundStart === -1) break;

      const foundEnd = buffer.indexOf(eoi, foundStart + 3);
      if (foundEnd === -1) break;

      const imgBuf = buffer.slice(foundStart, foundEnd + 2);
      if (imgBuf.length > 4096) {
        candidates.push(imgBuf);
      }
      startIdx = foundEnd + 2;
    }

    const validated: Buffer[] = [];
    for (const img of candidates.slice(0, 8)) {
      try {
        const meta = await sharp(img).metadata();
        if ((meta.width || 0) >= 120 && (meta.height || 0) >= 120) {
          validated.push(img);
        }
      } catch {
        // Skip invalid stream slice
      }
    }
    return validated;
  }
}

export const pdfService = new PDFService();
