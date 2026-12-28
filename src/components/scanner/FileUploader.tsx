import React, { useRef, useState } from 'react';
import { UploadCloud, FileText, Image as ImageIcon, X, AlertCircle, FileCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface FileUploaderProps {
  selectedFile: File | null;
  previewUrl: string | null;
  onFileSelect: (file: File) => void;
  onRemove: () => void;
  isAnalyzing?: boolean;
}

export const FileUploader: React.FC<FileUploaderProps> = ({
  selectedFile,
  previewUrl,
  onFileSelect,
  onRemove,
  isAnalyzing = false,
}) => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const validateAndProcessFile = (file: File) => {
    setFileError(null);
    const validExtensions = /\.(jpe?g|png|webp|pdf)$/i;
    const validMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    if (!validExtensions.test(file.name) && !validMimes.includes(file.type)) {
      setFileError(t('unsupportedFormat'));
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setFileError(t('fileExceedsLimit'));
      return;
    }

    if (file.size === 0) {
      setFileError(t('fileEmpty'));
      return;
    }

    onFileSelect(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndProcessFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndProcessFile(e.target.files[0]);
    }
  };

  const isPdf = selectedFile?.type === 'application/pdf' || selectedFile?.name.toLowerCase().endsWith('.pdf');

  return (
    <div className="w-full">
      {fileError && (
        <div className="mb-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{fileError}</span>
        </div>
      )}

      {!selectedFile ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-3xl p-10 text-center cursor-pointer transition-all duration-200 ${
            isDragging
              ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 scale-[1.01]'
              : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 bg-slate-50/40 dark:bg-slate-900/40 hover:bg-slate-50/80 dark:hover:bg-slate-900/70'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleFileInputChange}
            className="hidden"
          />

          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <UploadCloud className="w-7 h-7" />
          </div>

          <h4 className="font-bold text-slate-800 dark:text-white text-base mb-1">
            {t('dropzoneTitle')}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-4">
            {t('dropzoneSubtitle')}
          </p>

          <button
            type="button"
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-semibold text-xs transition-colors shadow-sm cursor-pointer"
          >
            {t('chooseFileBtn')}
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            {/* Thumbnail or Document Badge with Laser Scan */}
            <div className="relative w-28 h-28 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center shadow-inner group">
              {isPdf ? (
                <div className="flex flex-col items-center justify-center text-rose-600 dark:text-rose-400">
                  <FileText className="w-12 h-12" />
                  <span className="text-[10px] font-bold uppercase mt-1">PDF</span>
                </div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Prescription Preview"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <ImageIcon className="w-10 h-10 text-slate-400" />
              )}

              {/* High-tech Laser Beam Scanner Animation */}
              {isAnalyzing && (
                <div className="absolute inset-0 pointer-events-none overflow-hidden">
                  {/* Glowing Laser Line */}
                  <div 
                    className="absolute left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-blue-400 to-indigo-400 shadow-[0_0_12px_rgba(34,211,238,0.9)] z-20 animate-bounce-soft"
                    style={{
                      animation: 'float 2s ease-in-out infinite',
                    }}
                  />
                  {/* Laser wash gradient */}
                  <div className="absolute inset-0 bg-gradient-to-b from-blue-500/20 via-transparent to-transparent animate-pulse" />
                </div>
              )}
            </div>

            {/* File Info */}
            <div className="flex-1 text-center sm:text-left overflow-hidden">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 text-blue-700 dark:text-blue-400 text-xs font-semibold mb-0.5">
                {isAnalyzing ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
                    <span className="text-shimmer font-bold">{t('analyzingText') || 'Scanning document...'}</span>
                  </>
                ) : (
                  <>
                    <FileCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{t('readyForAnalysis')}</span>
                  </>
                )}
              </div>
              <h5 className="font-bold text-slate-900 dark:text-white text-sm truncate max-w-full" title={selectedFile.name}>
                {selectedFile.name}
              </h5>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {(selectedFile.size / 1024).toFixed(1)} KB • {isPdf ? 'PDF' : t('imageLabel')}
              </p>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
              >
                {t('replaceFile')}
              </button>
              <button
                type="button"
                onClick={onRemove}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                title={t('removeFile')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
