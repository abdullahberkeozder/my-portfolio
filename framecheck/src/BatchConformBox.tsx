import { useRef, useState, type DragEvent } from 'react';
import { Download, FileText, Layers, Upload } from 'lucide-react';
import {
  batchZipFilename, buildBatchZipEntries, conformSubtitleFiles, type BatchConformFileResult,
} from './batch-conform';
import { downloadFile } from './download';
import type { TransferSummary } from './transfer-summary';
import { downloadZip } from './zip-export';

interface Props {
  summary: TransferSummary;
  disabled?: boolean;
}

export default function BatchConformBox({ summary, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<BatchConformFileResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const canRun = !disabled && !busy && summary.sections.length > 0;
  const totalTransferred = results.reduce((sum, item) => sum + item.transferredCount, 0);
  const totalSkipped = results.reduce((sum, item) => sum + item.skippedCount, 0);
  const conformedCount = results.filter((item) => item.srt).length;
  const errorCount = results.filter((item) => item.error).length;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    if (inputRef.current) inputRef.current.value = '';
    setBusy(true);
    try {
      const next = await conformSubtitleFiles(summary.sections, files);
      setResults(next);
    } finally {
      setBusy(false);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!canRun) return;
    event.preventDefault();
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!canRun) return;
    event.preventDefault();
    setDragging(false);
    const dropped = Array.from(event.dataTransfer.files).filter((file) => /\.(srt|vtt)$/i.test(file.name));
    if (!dropped.length) return;
    setBusy(true);
    void conformSubtitleFiles(summary.sections, dropped)
      .then(setResults)
      .finally(() => setBusy(false));
  }

  return (
    <div className="batch-conform">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".srt,.vtt"
        hidden
        aria-label="Batch apply cut-map to other language subtitle files"
        onChange={(event) => { void handleFiles(event.target.files); }}
      />
      <div
        className="batch-conform-dropzone"
        data-dragging={dragging || undefined}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={(event) => {
          if (!canRun || (event.target as HTMLElement).closest('button')) return;
          inputRef.current?.click();
        }}
      >
        <span className="batch-drop-icon" aria-hidden="true"><Upload size={18} /></span>
        <button
          type="button"
          className="button batch-drop-trigger"
          disabled={!canRun}
          onClick={() => inputRef.current?.click()}
        >
          <Layers size={14} aria-hidden="true" />
          {busy ? 'Conforming languages…' : 'Batch apply to other languages'}
        </button>
        <span className="batch-conform-hint">Drag and drop .srt / .vtt files or click to browse</span>
      </div>
      {results.length > 0 && (
        <div className="batch-conform-results">
          <p role="status" className="batch-conform-status">
            {results.length} {results.length === 1 ? 'file' : 'files'} conformed
            {' · '}
            {totalTransferred} {totalTransferred === 1 ? 'cue' : 'cues'} aligned
            {' · '}
            {totalSkipped} skipped
            {errorCount > 0 ? ` · ${errorCount} failed` : ''}
          </p>
          <ul className="batch-conform-list" aria-label="Batch conformed subtitle files">
            {results.map((item) => (
              <li key={item.outputName} className="batch-conform-row">
                <div className="batch-conform-file">
                  <FileText size={16} className="batch-file-icon" aria-hidden="true" />
                  <div className="batch-conform-meta">
                    <strong title={item.sourceName}>{item.sourceName}</strong>
                    {item.error ? (
                      <span className="batch-conform-error">{item.error}</span>
                    ) : (
                      <div className="batch-conform-pills">
                        <span className="batch-pill batch-pill-aligned">{item.transferredCount} aligned</span>
                        <span className={item.skippedCount > 0 ? 'batch-pill batch-pill-skipped' : 'batch-pill'}>
                          {item.skippedCount} skipped
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                {item.srt && (
                  <button
                    type="button"
                    className="button"
                    aria-label={`Download ${item.outputName}`}
                    onClick={() => downloadFile(
                      new Blob([item.srt], { type: 'application/x-subrip;charset=utf-8' }),
                      item.outputName,
                    )}
                  >
                    <Download size={13} aria-hidden="true" /> SRT
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="sync-actions batch-conform-footer">
            <button
              type="button"
              className="button primary batch-zip-btn"
              disabled={!conformedCount}
              onClick={() => downloadZip(buildBatchZipEntries(results, summary), batchZipFilename(summary))}
            >
              <Download size={14} aria-hidden="true" /> Download ZIP
            </button>
            <button type="button" className="button" onClick={() => setResults([])}>
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
