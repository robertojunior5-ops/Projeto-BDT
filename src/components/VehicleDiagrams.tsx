import React, { useRef, useState } from 'react';
import { Camera, Maximize2, RefreshCw, Trash2, X } from 'lucide-react';
import { VEHICLE_PHOTO_VIEWS } from '../data/bdtSchema';
import type { VehiclePerimeterPhotos, VehiclePhotoView } from '../types';

interface VehicleDiagramsProps {
  photos?: Partial<VehiclePerimeterPhotos>;
  disabled?: boolean;
  onChangePhoto?: (view: VehiclePhotoView, dataUrl: string) => void;
}

const MAX_IMAGE_DIMENSION = 960;
const MAX_DATA_URL_CHARS = 650_000;

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido (JPEG, PNG ou WebP).'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let targetWidth = img.naturalWidth || img.width;
        let targetHeight = img.naturalHeight || img.height;

        if (targetWidth <= 0 || targetHeight <= 0) {
          throw new Error('Dimensões da imagem inválidas.');
        }

        if (targetWidth > MAX_IMAGE_DIMENSION || targetHeight > MAX_IMAGE_DIMENSION) {
          const ratio = Math.min(
            MAX_IMAGE_DIMENSION / targetWidth,
            MAX_IMAGE_DIMENSION / targetHeight
          );
          targetWidth = Math.max(1, Math.round(targetWidth * ratio));
          targetHeight = Math.max(1, Math.round(targetHeight * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Não foi possível processar a imagem no navegador.');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > MAX_DATA_URL_CHARS) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > MAX_DATA_URL_CHARS) {
          reject(new Error('A imagem é muito grande mesmo após compressão. Tente outra foto.'));
          return;
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Falha ao processar a foto.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler o arquivo de imagem selecionado.'));
    };

    img.src = objectUrl;
  });
}

function DiagramSvg({ view }: { view: VehiclePhotoView }) {
  if (view === 'frente') {
    return (
      <svg
        viewBox="0 0 160 88"
        className="w-full max-w-[150px] h-20 bdt-text-secondary"
        aria-label="Vista frontal do veículo"
      >
        <path
          d="M35 34 L48 16 L112 16 L125 34 Z"
          fill="#E2E8F0"
          fillOpacity="0.35"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M22 36 Q24 30 35 30 L125 30 Q136 30 138 36 L140 58 Q140 65 132 65 L28 65 Q20 65 20 58 Z"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="26"
          y="40"
          width="22"
          height="9"
          rx="2"
          fill="#CBD5E1"
          fillOpacity="0.5"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <rect
          x="112"
          y="40"
          width="22"
          height="9"
          rx="2"
          fill="#CBD5E1"
          fillOpacity="0.5"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <rect
          x="58"
          y="43"
          width="44"
          height="12"
          rx="2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <rect x="25" y="65" width="16" height="9" rx="2" fill="currentColor" />
        <rect x="119" y="65" width="16" height="9" rx="2" fill="currentColor" />
      </svg>
    );
  }

  if (view === 'lateralEsquerda') {
    return (
      <svg
        viewBox="0 0 180 88"
        className="w-full max-w-[165px] h-20 bdt-text-secondary"
        aria-label="Vista lateral esquerda do veículo"
      >
        <path
          d="M18 52 L24 38 L52 34 L72 20 L124 20 L146 36 L164 40 L166 56 L18 56 Z"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M58 35 L74 23 L121 23 L140 35 Z"
          fill="#E2E8F0"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <line x1="98" y1="23" x2="98" y2="55" stroke="currentColor" strokeWidth="1.1" />
        <circle cx="46" cy="58" r="12" fill="currentColor" />
        <circle cx="46" cy="58" r="5" fill="#94A3B8" />
        <circle cx="136" cy="58" r="12" fill="currentColor" />
        <circle cx="136" cy="58" r="5" fill="#94A3B8" />
      </svg>
    );
  }

  if (view === 'lateralDireita') {
    return (
      <svg
        viewBox="0 0 180 88"
        className="w-full max-w-[165px] h-20 bdt-text-secondary"
        aria-label="Vista lateral direita do veículo"
      >
        <path
          d="M162 52 L156 38 L128 34 L108 20 L56 20 L34 36 L16 40 L14 56 L162 56 Z"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M122 35 L106 23 L59 23 L40 35 Z"
          fill="#E2E8F0"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <line x1="82" y1="23" x2="82" y2="55" stroke="currentColor" strokeWidth="1.1" />
        <circle cx="44" cy="58" r="12" fill="currentColor" />
        <circle cx="44" cy="58" r="5" fill="#94A3B8" />
        <circle cx="134" cy="58" r="12" fill="currentColor" />
        <circle cx="134" cy="58" r="5" fill="#94A3B8" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 160 88"
      className="w-full max-w-[150px] h-20 bdt-text-secondary"
      aria-label="Vista traseira do veículo"
    >
      <path
        d="M35 34 L48 16 L112 16 L125 34 Z"
        fill="#E2E8F0"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M22 36 Q24 30 35 30 L125 30 Q136 30 138 36 L140 58 Q140 65 132 65 L28 65 Q20 65 20 58 Z"
        fill="currentColor"
        fillOpacity="0.08"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="26"
        y="38"
        width="24"
        height="10"
        rx="2"
        fill="#EF4444"
        fillOpacity="0.35"
        stroke="#DC2626"
        strokeWidth="1.2"
      />
      <rect
        x="110"
        y="38"
        width="24"
        height="10"
        rx="2"
        fill="#EF4444"
        fillOpacity="0.35"
        stroke="#DC2626"
        strokeWidth="1.2"
      />
      <rect
        x="64"
        y="45"
        width="32"
        height="10"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <rect x="25" y="65" width="16" height="9" rx="2" fill="currentColor" />
      <rect x="119" y="65" width="16" height="9" rx="2" fill="currentColor" />
    </svg>
  );
}

export function VehicleDiagrams({
  photos = {},
  disabled = false,
  onChangePhoto,
}: VehicleDiagramsProps) {
  const inputRefs = useRef<Partial<Record<VehiclePhotoView, HTMLInputElement | null>>>({});
  const [processingView, setProcessingView] = useState<VehiclePhotoView | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewView, setPreviewView] = useState<VehiclePhotoView | null>(null);

  const handleFileSelected = async (
    view: VehiclePhotoView,
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onChangePhoto) return;

    setUploadError(null);
    setProcessingView(view);
    try {
      const compressedDataUrl = await compressImageToDataUrl(file);
      onChangePhoto(view, compressedDataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Erro ao carregar a foto.');
    } finally {
      setProcessingView(null);
    }
  };

  const previewMeta = previewView
    ? VEHICLE_PHOTO_VIEWS.find((v) => v.key === previewView) ?? null
    : null;
  const previewSrc = previewView ? photos[previewView] || '' : '';

  return (
    <div className="space-y-3">
      {uploadError && (
        <div className="px-3 py-2 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-md text-xs text-red-800 dark:text-red-200">
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {VEHICLE_PHOTO_VIEWS.map((item) => {
          const photoDataUrl = photos[item.key] || '';
          const hasPhoto = Boolean(photoDataUrl);
          const isProcessing = processingView === item.key;

          return (
            <div
              key={item.key}
              className="bdt-panel rounded-lg p-3 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold">{item.label}</span>
                  <span className="text-[11px] bdt-text-muted">
                    {hasPhoto ? 'Foto anexada' : 'Sem foto'}
                  </span>
                </div>
                <p className="text-[11px] bdt-text-muted mb-2.5">{item.description}</p>

                <div className="h-32 w-full rounded-md bdt-panel-subtle overflow-hidden flex items-center justify-center">
                  {hasPhoto ? (
                    <button
                      type="button"
                      onClick={() => setPreviewView(item.key)}
                      className="w-full h-full block focus-visible:outline-2"
                      style={{ outlineColor: 'var(--accent)' }}
                      title={`Ampliar foto: ${item.label}`}
                    >
                      <img
                        src={photoDataUrl}
                        alt={`Foto da vistoria - ${item.label}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <DiagramSvg view={item.key} />
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={(el) => {
                    inputRefs.current[item.key] = el;
                  }}
                  type="file"
                  accept="image/*"
                  disabled={disabled || isProcessing}
                  onChange={(e) => handleFileSelected(item.key, e)}
                  className="hidden"
                  aria-label={`Selecionar foto para ${item.label}`}
                />

                {!disabled && onChangePhoto && (
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => inputRefs.current[item.key]?.click()}
                    className="bdt-btn-secondary flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {hasPhoto ? (
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {isProcessing
                        ? 'Processando...'
                        : hasPhoto
                        ? 'Substituir Foto'
                        : 'Carregar Foto'}
                    </span>
                  </button>
                )}

                {hasPhoto && (
                  <button
                    type="button"
                    onClick={() => setPreviewView(item.key)}
                    aria-label={`Ampliar foto ${item.label}`}
                    title="Ampliar foto"
                    className="bdt-btn-secondary inline-flex items-center justify-center min-w-[44px] sm:min-w-[38px] p-2 rounded-md transition-colors shrink-0"
                  >
                    <Maximize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                )}

                {hasPhoto && !disabled && onChangePhoto && (
                  <button
                    type="button"
                    onClick={() => onChangePhoto(item.key, '')}
                    aria-label={`Remover foto ${item.label}`}
                    title="Remover foto"
                    className="inline-flex items-center justify-center min-w-[44px] sm:min-w-[38px] min-h-[44px] sm:min-h-[38px] p-2 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 bg-transparent rounded-md hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {previewView && previewSrc && previewMeta && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto da vistoria - ${previewMeta.label}`}
          onClick={() => setPreviewView(null)}
        >
          <div
            className="bdt-panel rounded-lg max-w-3xl w-full max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b bdt-border flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">
                  Foto de Perímetro — {previewMeta.label}
                </h3>
                <p className="text-xs bdt-text-muted">{previewMeta.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewView(null)}
                aria-label="Fechar visualização"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center bdt-text-muted hover:opacity-80 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bdt-panel-subtle border-0 p-4 flex items-center justify-center flex-1 overflow-auto">
              <img
                src={previewSrc}
                alt={`Foto ampliada - ${previewMeta.label}`}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[68dvh] object-contain rounded border bdt-border"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
