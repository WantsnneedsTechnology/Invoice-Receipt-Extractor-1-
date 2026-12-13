import React, { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Loader2, FileText } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfViewerProps {
  dataUrl: string;
  zoom: number;
  fileName: string;
}

interface RenderedPage {
  pageNumber: number;
  imageSrc: string;
  width: number;
  height: number;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({
  dataUrl,
  zoom,
  fileName,
}) => {
  const [pages, setPages] = useState<RenderedPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    async function renderAllPages() {
      try {
        const bytes = dataUrlToUint8Array(dataUrl);
        const loadingTask = pdfjsLib.getDocument({ data: bytes });
        const pdf = await loadingTask.promise;

        const rendered: RenderedPage[] = [];
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          // Render at crisp 2x scale so zooming stays sharp
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({
            canvasContext: ctx,
            canvas,
            viewport,
          }).promise;

          rendered.push({
            pageNumber: pageNum,
            imageSrc: canvas.toDataURL('image/png'),
            width: Math.round(viewport.width / 2),
            height: Math.round(viewport.height / 2),
          });
        }

        if (!cancelled) {
          setPages(rendered);
          setLoading(false);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to render PDF preview.'
          );
          setLoading(false);
        }
      }
    }

    renderAllPages();
    return () => {
      cancelled = true;
    };
  }, [dataUrl]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-2 py-12">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <span className="text-xs font-medium">Rendering PDF pages...</span>
      </div>
    );
  }

  if (error || pages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-2 py-12 text-center px-4">
        <FileText className="w-8 h-8 text-slate-400" />
        <p className="text-sm font-medium">Could not preview PDF inline</p>
        {error && <p className="text-xs text-slate-500">{error}</p>}
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col items-center gap-4">
      {pages.map((p) => (
        <div
          key={p.pageNumber}
          className="bg-white border border-slate-300 rounded-lg shadow-sm overflow-hidden"
          style={{
            width: `${Math.round(p.width * zoom)}px`,
            maxWidth: zoom <= 1 ? '100%' : 'none',
          }}
        >
          <img
            src={p.imageSrc}
            alt={`${fileName} — Page ${p.pageNumber}`}
            referrerPolicy="no-referrer"
            className="w-full h-auto block"
          />
          {pages.length > 1 && (
            <div className="px-3 py-1 bg-slate-50 border-t border-slate-200 text-[11px] font-mono-tabular text-slate-500 text-center">
              Page {p.pageNumber} of {pages.length}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
