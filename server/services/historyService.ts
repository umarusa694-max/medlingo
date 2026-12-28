import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { PrescriptionAnalysisResult } from '../providers/types.js';

const HISTORY_DIR = path.resolve(process.cwd(), 'server/data');
const HISTORY_FILE = path.join(HISTORY_DIR, 'history.json');

export interface HistoryItem {
  id: string;
  createdAt: string;
  userId?: string;
  fileName?: string;
  doctorName: string;
  clinicOrHospital: string;
  patientName: string;
  date: string;
  medicineCount: number;
  medicineNames: string[];
  summary: string;
  analysis: PrescriptionAnalysisResult;
}

export class HistoryService {
  constructor() {
    this.ensureStorage();
  }

  private ensureStorage() {
    if (!fs.existsSync(HISTORY_DIR)) {
      fs.mkdirSync(HISTORY_DIR, { recursive: true });
    }
    if (!fs.existsSync(HISTORY_FILE)) {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify([], null, 2), 'utf-8');
    }
  }

  private readAll(): HistoryItem[] {
    try {
      this.ensureStorage();
      const raw = fs.readFileSync(HISTORY_FILE, 'utf-8');
      return JSON.parse(raw);
    } catch (err) {
      console.error('[HistoryService] Error reading history:', err);
      return [];
    }
  }

  private writeAll(items: HistoryItem[]) {
    try {
      this.ensureStorage();
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(items, null, 2), 'utf-8');
    } catch (err) {
      console.error('[HistoryService] Error writing history:', err);
    }
  }

  public getAll(userId?: string): HistoryItem[] {
    if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
      return [];
    }
    const cleanUserId = userId.trim();
    const all = this.readAll();
    return all
      .filter(item => Boolean(item.userId) && item.userId === cleanUserId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getById(id: string, userId?: string): HistoryItem | null {
    if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
      return null;
    }
    const cleanUserId = userId.trim();
    const all = this.readAll();
    return all.find(item => item.id === id && Boolean(item.userId) && item.userId === cleanUserId) || null;
  }

  public save(analysis: PrescriptionAnalysisResult, metadata?: { userId?: string; fileName?: string }): HistoryItem {
    const all = this.readAll();
    const medList = (analysis.medicineAnalysis && analysis.medicineAnalysis.length > 0 
      ? analysis.medicineAnalysis 
      : analysis.medicines) || [];
    const medicineNames = medList.map(m => m.medicineName || m.name).filter(Boolean);
    const doctorName = analysis.prescriptionDetails?.doctorName || analysis.doctorName || 'Not Specified';
    const clinicOrHospital = analysis.prescriptionDetails?.hospitalName || analysis.clinicOrHospital || 'Not Specified';
    const patientName = analysis.prescriptionDetails?.patientName || analysis.patientName || 'Not Specified';
    const date = analysis.prescriptionDetails?.prescriptionDate || analysis.date || new Date().toISOString().split('T')[0];
    const instructions = analysis.prescriptionDetails?.instructions || analysis.generalInstructions || '';
    
    const newItem: HistoryItem = {
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      userId: metadata?.userId || 'guest',
      fileName: metadata?.fileName || 'Prescription',
      doctorName,
      clinicOrHospital,
      patientName,
      date,
      medicineCount: medicineNames.length,
      medicineNames,
      summary: `${medicineNames.length} medication(s) analyzed. ${instructions ? instructions.slice(0, 100) + '...' : ''}`,
      analysis,
    };

    all.unshift(newItem); // newest first
    // keep up to 100 recent entries
    if (all.length > 100) {
      all.length = 100;
    }
    this.writeAll(all);
    return newItem;
  }

  public delete(id: string, userId?: string): boolean {
    if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
      return false;
    }
    const cleanUserId = userId.trim();
    const all = this.readAll();
    const filtered = all.filter(item => !(item.id === id && Boolean(item.userId) && item.userId === cleanUserId));
    if (filtered.length !== all.length) {
      this.writeAll(filtered);
      return true;
    }
    return false;
  }
}

export const historyService = new HistoryService();
