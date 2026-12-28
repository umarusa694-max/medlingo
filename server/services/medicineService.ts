import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MedicineDetail } from '../providers/types.js';
import { aiProvider, AIServiceError } from '../providers/aiProvider.js';

const DB_PATH = path.resolve(process.cwd(), 'server/data/medicines.json');

export class MedicineService {
  private localMedicines: MedicineDetail[] = [];

  constructor() {
    this.loadLocalDatabase();
  }

  private loadLocalDatabase() {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf-8');
        this.localMedicines = JSON.parse(raw);
      }
    } catch (err) {
      console.warn('[MedicineService] Failed to load local medicines file:', err);
      this.localMedicines = [];
    }
  }

  /**
   * Search for a medicine by name: checks local database first, then queries AI
   */
  public async getMedicineInfo(query: string): Promise<MedicineDetail> {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) {
      throw new Error('Please provide a valid medicine name to search.');
    }

    // 1. Search local curated database
    const localMatch = this.localMedicines.find(m => 
      m.name.toLowerCase().includes(cleanQuery) || 
      m.genericName.toLowerCase().includes(cleanQuery)
    );

    if (localMatch) {
      return localMatch;
    }

    // 2. Query AI Provider
    try {
      const aiResult = await aiProvider.searchMedicine(query);
      return aiResult;
    } catch (err: any) {
      console.error('[MedicineService] AI medicine lookup failed:', err?.message || err);
      if (err instanceof AIServiceError) {
        throw err;
      }
      throw new AIServiceError();
    }
  }

  /**
   * Get list of top recommended / common medicines for instant chips
   */
  public getCommonMedicines(): Array<{ name: string; genericName: string; category: string }> {
    return this.localMedicines.map(m => ({
      name: m.name.split(' (')[0],
      genericName: m.genericName,
      category: m.category,
    }));
  }
}

export const medicineService = new MedicineService();
