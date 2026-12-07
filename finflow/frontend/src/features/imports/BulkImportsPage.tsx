import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  RefreshCw,
  Search,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api, ApiError, formatDateTime } from '../../lib/api';
import type { ImportErrorPage, ImportJob, ImportOverview } from '../../lib/types';

interface Props {
  token: string;
  refreshTick: number;
  onRefresh: () => void;
}

const MAX_FILE_BYTES = 157_286_400; // 150 MB
const PAGE_SIZE = 10;
const ERROR_PAGE_SIZE = 20;

const SCHEMA_COLUMNS = [
  'Customer ID',
  'First Name',
  'Last Name',
  'National ID',
  'Email',
  'Phone',
  'Birth Date',
  'Created Date',
] as const;

type StatusFilter = '' | ImportJob['status'];

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: '', label: 'ALL' },
  { value: 'PENDING', label: 'PENDING' },
  { value: 'PROCESSING', label: 'PROCESSING' },
  { value: 'COMPLETED', label: 'COMPLETED' },
  { value: 'PARTIALLY_COMPLETED', label: 'PARTIALLY COMPLETED' },
  { value: 'FAILED', label: 'FAILED' },
];

function formatNumber(value: number | null | undefined): string {
  return (value ?? 0).toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`;
  const mins = Math.floor(ms / 60_000);
  const secs = ((ms % 60_000) / 1000).toFixed(1);
  return `${mins}m ${secs}s`;
}

function statusBadgeStyle(status: ImportJob['status']): {
  bg: string;
  color: string;
  label: string;
} {
  switch (status) {
    case 'PENDING':
      return { bg: '#f1f5f9', color: '#475569', label: 'Pending' };
    case 'PROCESSING':
      return { bg: '#dbeafe', color: '#1d4ed8', label: 'Processing' };
    case 'COMPLETED':
      return { bg: 'var(--positive-bg)', color: 'var(--positive)', label: 'Completed' };
    case 'PARTIALLY_COMPLETED':
      return { bg: 'var(--warning-bg)', color: 'var(--warning)', label: 'Partially Completed' };
    case 'FAILED':
      return { bg: 'var(--danger-bg)', color: 'var(--danger)', label: 'Failed' };
  }
}

function StatusBadge({ status }: { status: ImportJob['status'] }) {
  const style = statusBadgeStyle(status);
  return (
    <span
      className="pill"
      style={{
        background: style.bg,
        color: style.color,
        whiteSpace: 'nowrap',
      }}
    >
      {status === 'PROCESSING' && (
        <Loader2
          size={12}
          aria-hidden="true"
          style={{ animation: 'spin 1s linear infinite' }}
        />
      )}
      {status === 'COMPLETED' && <CheckCircle2 size={12} aria-hidden="true" />}
      {status === 'PARTIALLY_COMPLETED' && <AlertTriangle size={12} aria-hidden="true" />}
      {status === 'FAILED' && <AlertCircle size={12} aria-hidden="true" />}
      {status === 'PENDING' && <Clock size={12} aria-hidden="true" />}
      {style.label}
    </span>
  );
}

export default function BulkImportsPage({ token, refreshTick, onRefresh }: Props) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [page, setPage] = useState(0);
  const [overview, setOverview] = useState<ImportOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  const [downloadingSample, setDownloadingSample] = useState(false);
  const [runningSample, setRunningSample] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [exportingJobId, setExportingJobId] = useState<string | null>(null);

  // Slide-over drawer state
  const [selectedJob, setSelectedJob] = useState<ImportJob | null>(null);
  const [errorTypeFilter, setErrorTypeFilter] = useState<'' | 'VALIDATION' | 'DUPLICATE'>('');
  const [errorSearch, setErrorSearch] = useState('');
  const [debouncedErrorSearch, setDebouncedErrorSearch] = useState('');
  const [errorPage, setErrorPage] = useState(0);
  const [errorData, setErrorData] = useState<ImportErrorPage | null>(null);
  const [errorLoading, setErrorLoading] = useState(false);
  const [errorLoadMsg, setErrorLoadMsg] = useState('');
  const [errorRetryTick, setErrorRetryTick] = useState(0);
  const [expandedErrorIds, setExpandedErrorIds] = useState<Set<number>>(new Set());
  const [exportingErrors, setExportingErrors] = useState(false);

  const applyOverviewUpdate = useCallback((res: ImportOverview) => {
    setOverview(res);
    setSelectedJob((prev) => {
      if (!prev) return null;
      const updated = res.items.find((item) => item.id === prev.id);
      if (!updated) return prev;
      if (
        (prev.status === 'PENDING' || prev.status === 'PROCESSING') &&
        updated.status !== prev.status
      ) {
        setErrorRetryTick((t) => t + 1);
      }
      return updated;
    });
  }, []);

  // Primary overview & jobs fetch
  useEffect(() => {
    let active = true;
    setLoading((prev) => (overview === null ? true : prev));
    setLoadError('');
    api
      .listImports(token, statusFilter || undefined, page, PAGE_SIZE)
      .then((res) => {
        if (active) applyOverviewUpdate(res);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof ApiError ? err.message : 'Could not load bulk import jobs.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, statusFilter, page, refreshTick, retryTick, applyOverviewUpdate]);

  const hasActiveJobs = useMemo(
    () =>
      Boolean(
        overview &&
          (overview.activeJobs > 0 ||
            overview.items.some((j) => j.status === 'PENDING' || j.status === 'PROCESSING'))
      ),
    [overview]
  );

  // Auto-poll every 900ms while any job is PENDING or PROCESSING
  useEffect(() => {
    if (!hasActiveJobs) return;
    let active = true;
    const intervalId = window.setInterval(() => {
      api
        .listImports(token, statusFilter || undefined, page, PAGE_SIZE)
        .then((res) => {
          if (active) applyOverviewUpdate(res);
        })
        .catch(() => {
          // Silently ignore transient polling errors; primary load handles explicit error banner
        });
    }, 900);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [hasActiveJobs, token, statusFilter, page, applyOverviewUpdate]);

  // Debounce drawer search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedErrorSearch(errorSearch);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [errorSearch]);

  // Reset drawer state when switching selected job
  useEffect(() => {
    setErrorTypeFilter('');
    setErrorSearch('');
    setDebouncedErrorSearch('');
    setErrorPage(0);
    setExpandedErrorIds(new Set());
    setErrorData(null);
    setErrorLoadMsg('');
  }, [selectedJob?.id]);

  // Fetch paginated error rows for selected job
  useEffect(() => {
    if (!selectedJob) return;
    let active = true;
    setErrorLoading(true);
    setErrorLoadMsg('');
    api
      .listImportErrors(token, selectedJob.id, {
        errorType: errorTypeFilter || undefined,
        search: debouncedErrorSearch.trim() || undefined,
        page: errorPage,
        size: ERROR_PAGE_SIZE,
      })
      .then((res) => {
        if (active) setErrorData(res);
      })
      .catch((err) => {
        if (!active) return;
        setErrorLoadMsg(err instanceof ApiError ? err.message : 'Could not load import error report.');
      })
      .finally(() => {
        if (active) setErrorLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, selectedJob?.id, errorTypeFilter, debouncedErrorSearch, errorPage, errorRetryTick]);

  // Escape key closes drawer
  useEffect(() => {
    if (!selectedJob) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelectedJob(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedJob]);

  async function handleDownloadSampleCsv() {
    setDownloadingSample(true);
    try {
      await api.downloadSampleCsv(token);
      toast.success('Downloaded 10k sample CSV (customers-onboarding-10k.csv).');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not download sample CSV.');
    } finally {
      setDownloadingSample(false);
    }
  }

  async function handleRunSampleImport() {
    setRunningSample(true);
    try {
      const job = await api.runSampleImport(token);
      toast.success(`Started sample import ${job.jobReference} (10,500 rows).`);
      setPage(0);
      setStatusFilter('');
      setRetryTick((t) => t + 1);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not start sample import.');
    } finally {
      setRunningSample(false);
    }
  }

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const validFiles: File[] = [];
    for (const file of files) {
      const isCsv = file.name.toLowerCase().endsWith('.csv');
      if (!isCsv) {
        toast.error(`"${file.name}" is not a valid .csv file.`);
        continue;
      }
      if (file.size === 0) {
        toast.error(`"${file.name}" is empty.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`"${file.name}" exceeds the 150 MB limit (${formatBytes(file.size)}).`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    const names = validFiles.map((f) => f.name);
    setUploadingFiles((prev) => [...prev, ...names]);

    try {
      const results = await Promise.allSettled(
        validFiles.map((file) => api.uploadImportCsv(token, file))
      );

      let queuedCount = 0;
      results.forEach((result, idx) => {
        const fileName = validFiles[idx].name;
        if (result.status === 'fulfilled') {
          queuedCount += 1;
          toast.success(`Queued ${result.value.jobReference} (${fileName}) for background ingestion.`);
        } else {
          const reason = result.reason;
          toast.error(
            reason instanceof ApiError
              ? `${fileName}: ${reason.message}`
              : `Could not upload "${fileName}".`
          );
        }
      });

      if (queuedCount > 0) {
        setPage(0);
        setStatusFilter('');
        setRetryTick((t) => t + 1);
        onRefresh();
      }
    } finally {
      setUploadingFiles((prev) => prev.filter((n) => !names.includes(n)));
    }
  }

  async function handleQuickExportJobErrors(e: React.MouseEvent, job: ImportJob) {
    e.stopPropagation();
    setExportingJobId(job.id);
    try {
      await api.downloadImportErrorsCsv(token, job.id, job.jobReference);
      toast.success(`Exported error report for ${job.jobReference}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not export error report CSV.');
    } finally {
      setExportingJobId(null);
    }
  }

  async function handleDrawerExportErrors() {
    if (!selectedJob) return;
    setExportingErrors(true);
    try {
      await api.downloadImportErrorsCsv(
        token,
        selectedJob.id,
        selectedJob.jobReference,
        errorTypeFilter || undefined
      );
      toast.success(`Exported error report CSV for ${selectedJob.jobReference}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not export error report CSV.');
    } finally {
      setExportingErrors(false);
    }
  }

  function toggleRawRecord(errorId: number) {
    setExpandedErrorIds((prev) => {
      const next = new Set(prev);
      if (next.has(errorId)) {
        next.delete(errorId);
      } else {
        next.add(errorId);
      }
      return next;
    });
  }

  const jobs = overview?.items ?? [];
  const activeJobsList = useMemo(
    () => jobs.filter((j) => j.status === 'PENDING' || j.status === 'PROCESSING'),
    [jobs]
  );
  const latestJob = jobs[0] ?? null;

  const isInitialLoading = loading && !overview;

  return (
    <div className="page-enter">
      {/* Inline keyframes for spinning indicator when PROCESSING */}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1>Bulk Customer Onboarding</h1>
          <p className="page-subtitle">
            Stream, validate, and deduplicate up to 1,000,000 customer records per CSV file.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn"
            disabled={downloadingSample}
            onClick={handleDownloadSampleCsv}
          >
            {downloadingSample ? (
              <Loader2 size={15} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Download size={15} aria-hidden="true" />
            )}
            {downloadingSample ? 'Downloading...' : 'Download 10k Sample CSV'}
          </button>

          <button
            type="button"
            className="btn btn-forest"
            disabled={runningSample}
            onClick={handleRunSampleImport}
          >
            {runningSample ? (
              <Loader2 size={15} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Play size={15} aria-hidden="true" />
            )}
            {runningSample ? 'Starting Import...' : 'Run 10,500-Row Sample Import'}
          </button>
        </div>
      </div>

      {/* Error Banner with Retry */}
      {loadError && (
        <div
          className="alert alert-error"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>{loadError}</span>
          <button
            type="button"
            className="btn"
            style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
            onClick={() => setRetryTick((t) => t + 1)}
          >
            <RefreshCw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))',
          gap: 16,
          marginBottom: 20,
        }}
      >
        {isInitialLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="card" style={{ padding: '20px 22px' }}>
              <div className="skeleton" style={{ height: 14, width: '58%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 30, width: '44%', marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 12, width: '70%' }} />
            </div>
          ))
        ) : (
          <>
            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="balance-label">Central Onboarded Customers</span>
                <span
                  className="quick-icon"
                  style={{ width: 32, height: 32, background: 'var(--positive-bg)', color: 'var(--positive)' }}
                >
                  <Users size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, margin: '8px 0 4px', letterSpacing: '-0.03em' }}>
                {formatNumber(overview?.totalOnboardedCustomers)}
              </div>
              <span style={{ fontSize: '0.77rem', color: 'var(--muted)' }}>
                Deduplicated central registry
              </span>
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="balance-label">Total Import Jobs</span>
                <span
                  className="quick-icon"
                  style={{ width: 32, height: 32, background: 'var(--surface-subtle)', color: 'var(--forest-800)' }}
                >
                  <Database size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, margin: '8px 0 4px', letterSpacing: '-0.03em' }}>
                {formatNumber(overview?.totalJobs)}
              </div>
              <span style={{ fontSize: '0.77rem', color: 'var(--muted)' }}>
                Historical &amp; queued batches
              </span>
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="balance-label">Active Background Workers</span>
                <span
                  className="quick-icon"
                  style={{
                    width: 32,
                    height: 32,
                    background: (overview?.activeJobs ?? 0) > 0 ? '#dbeafe' : 'var(--surface-subtle)',
                    color: (overview?.activeJobs ?? 0) > 0 ? '#1d4ed8' : 'var(--muted)',
                  }}
                >
                  <Activity size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, margin: '8px 0 4px', letterSpacing: '-0.03em' }}>
                {formatNumber(overview?.activeJobs)}
              </div>
              <span className="sync-badge" style={{ fontSize: '0.77rem' }}>
                {(overview?.activeJobs ?? 0) > 0 ? (
                  <>
                    <span className="sync-dot" style={{ background: '#2563eb' }} />
                    Live polling every 900ms
                  </>
                ) : (
                  'Workers idle'
                )}
              </span>
            </div>

            <div className="card" style={{ padding: '20px 22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="balance-label">Latest Throughput</span>
                <span
                  className="quick-icon"
                  style={{ width: 32, height: 32, background: 'rgba(232, 255, 89, 0.35)', color: 'var(--forest-900)' }}
                >
                  <FileSpreadsheet size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, margin: '8px 0 4px', letterSpacing: '-0.03em' }}>
                {formatNumber(latestJob?.rowsPerSecond)} rows/sec
              </div>
              <span style={{ fontSize: '0.77rem', color: 'var(--muted)' }}>
                {latestJob ? `Job ${latestJob.jobReference}` : 'No jobs executed yet'}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Drag & Drop CSV Upload Card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Upload Customer CSV Batch</h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.83rem', color: 'var(--muted)' }}>
              Drop one or multiple <code style={{ fontWeight: 600 }}>.csv</code> files (up to 150 MB each) to run concurrent ingestion jobs.
            </p>
          </div>
          {uploadingFiles.length > 0 && (
            <span className="pill" style={{ background: '#dbeafe', color: '#1d4ed8' }}>
              <Loader2 size={13} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
              Uploading <span className="tabular">{uploadingFiles.length}</span>{' '}
              {uploadingFiles.length === 1 ? 'file' : 'files'}...
            </span>
          )}
        </div>

        <input
          ref={fileInputRef}
          id="bulk-csv-upload-input"
          type="file"
          accept=".csv,text/csv"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void processFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void processFiles(e.dataTransfer.files);
            }
          }}
          style={{
            border: `2px dashed ${isDragging ? 'var(--forest-700)' : 'var(--border-strong)'}`,
            borderRadius: 'var(--radius-lg)',
            background: isDragging ? 'rgba(232, 255, 89, 0.14)' : 'var(--canvas)',
            padding: '26px 20px',
            textAlign: 'center',
            transition: 'border-color 150ms ease, background 150ms ease',
          }}
        >
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 14,
              margin: '0 auto 12px',
              background: isDragging ? 'var(--forest-800)' : '#ffffff',
              color: isDragging ? 'var(--lime)' : 'var(--forest-800)',
              border: '1px solid var(--border)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <UploadCloud size={22} aria-hidden="true" />
          </div>

          <div style={{ fontWeight: 700, fontSize: '0.96rem', marginBottom: 4 }}>
            Drag &amp; drop CSV files here
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: 14 }}>
            Accepts UTF-8 <code style={{ fontWeight: 600 }}>.csv</code> up to 150 MB (157,286,400 bytes) per file · Multi-file selection supported
          </div>

          <button
            type="button"
            className="btn btn-forest"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadCloud size={15} aria-hidden="true" /> Select CSV File(s)
          </button>
        </div>

        {/* Concise Schema Reference Pill Row */}
        <div
          style={{
            marginTop: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--muted)', marginRight: 2 }}>
            Expected CSV Schema:
          </span>
          <span
            className="pill pill-other"
            style={{ fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.01em' }}
          >
            {SCHEMA_COLUMNS.join(' · ')}
          </span>
        </div>
      </div>

      {/* Live Progress Cards for Active Jobs (PENDING / PROCESSING) */}
      {activeJobsList.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
          {activeJobsList.map((job) => {
            const pct = Math.min(100, Math.max(0, job.progressPercent));
            return (
              <div
                key={job.id}
                className="card"
                style={{
                  padding: '18px 22px',
                  border: '1px solid rgba(29, 78, 216, 0.2)',
                  background:
                    'linear-gradient(120deg, rgba(219, 234, 254, 0.28) 0%, rgba(255, 255, 255, 0) 60%), var(--surface)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <strong className="tabular" style={{ fontSize: '0.96rem' }}>
                      {job.jobReference}
                    </strong>
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                      {job.fileName}
                    </span>
                    <StatusBadge status={job.status} />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: '0.83rem' }}>
                    <span className="tabular" style={{ fontWeight: 700, color: 'var(--forest-800)' }}>
                      {formatNumber(job.rowsPerSecond)} rows/sec
                    </span>
                    <span className="tabular" style={{ fontWeight: 700 }}>
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuenow={Math.round(pct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Progress for ${job.jobReference}`}
                >
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>

                <div
                  style={{
                    marginTop: 10,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    fontSize: '0.81rem',
                    color: 'var(--muted)',
                  }}
                >
                  <span className="tabular">
                    Processed <strong style={{ color: 'var(--ink)' }}>{formatNumber(job.processedRows)}</strong> of{' '}
                    <strong style={{ color: 'var(--ink)' }}>
                      {job.totalRows > 0 ? formatNumber(job.totalRows) : 'Streaming...'}
                    </strong>{' '}
                    rows
                  </span>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                    <span className="tabular" style={{ color: 'var(--positive)', fontWeight: 600 }}>
                      Succeeded: {formatNumber(job.succeededRows)}
                    </span>
                    <span className="tabular" style={{ color: 'var(--warning)', fontWeight: 600 }}>
                      Duplicates: {formatNumber(job.duplicateRows)}
                    </span>
                    <span className="tabular" style={{ color: 'var(--danger)', fontWeight: 600 }}>
                      Invalid: {formatNumber(job.failedRows)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Status Filter Bar & Historical Jobs Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="filter-bar"
          style={{
            marginBottom: 0,
            borderBottom: '1px solid var(--border)',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--muted)', marginRight: 4 }}>
              Status:
            </span>
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value || 'ALL'}
                  type="button"
                  className="filter-chip"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(0);
                  }}
                  style={
                    active
                      ? {
                          background: 'var(--forest-800)',
                          borderColor: 'var(--forest-800)',
                          color: '#ffffff',
                        }
                      : undefined
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="btn"
            style={{ minHeight: 34, padding: '0 14px', fontSize: '0.8rem' }}
            onClick={() => setRetryTick((t) => t + 1)}
          >
            <RefreshCw size={13} aria-hidden="true" /> Refresh
          </button>
        </div>

        <div className="table-scroll">
          <table className="tx-table">
            <thead>
              <tr>
                <th>Job Ref</th>
                <th>File</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>Succeeded</th>
                <th style={{ textAlign: 'right' }}>Duplicates</th>
                <th style={{ textAlign: 'right' }}>Invalid</th>
                <th style={{ textAlign: 'right' }}>Duration</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isInitialLoading && (
                <tr>
                  <td colSpan={9} style={{ padding: 24 }}>
                    <div className="skeleton" style={{ height: 22, marginBottom: 10 }} />
                    <div className="skeleton" style={{ height: 22, marginBottom: 10 }} />
                    <div className="skeleton" style={{ height: 22 }} />
                  </td>
                </tr>
              )}

              {!isInitialLoading && jobs.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '42px 20px', color: 'var(--muted)' }}>
                    No import jobs match the selected filter. Upload a CSV file or run the 10,500-row sample import above.
                  </td>
                </tr>
              )}

              {!isInitialLoading &&
                jobs.map((job) => {
                  const issueCount = job.failedRows + job.duplicateRows;
                  return (
                    <tr
                      key={job.id}
                      tabIndex={0}
                      aria-label={`Inspect import job ${job.jobReference}`}
                      onClick={() => setSelectedJob(job)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedJob(job);
                        }
                      }}
                    >
                      <td>
                        <strong className="tabular">{job.jobReference}</strong>
                        <span className="tx-sub">{formatDateTime(job.createdAt)}</span>
                      </td>
                      <td>
                        <strong style={{ display: 'block', maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {job.fileName}
                        </strong>
                        <span className="tx-sub tabular">{formatBytes(job.fileSizeBytes)}</span>
                      </td>
                      <td>
                        <StatusBadge status={job.status} />
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
                        {formatNumber(job.totalRows)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 600, color: 'var(--positive)' }}>
                        {formatNumber(job.succeededRows)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 600, color: job.duplicateRows > 0 ? 'var(--warning)' : 'var(--muted)' }}>
                        {formatNumber(job.duplicateRows)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 600, color: job.failedRows > 0 ? 'var(--danger)' : 'var(--muted)' }}>
                        {formatNumber(job.failedRows)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>
                        {formatDuration(job.durationMs)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          {issueCount > 0 && (
                            <button
                              type="button"
                              className="btn"
                              style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                              disabled={exportingJobId === job.id}
                              onClick={(e) => void handleQuickExportJobErrors(e, job)}
                            >
                              <Download size={13} aria-hidden="true" />
                              {exportingJobId === job.id ? 'Exporting...' : 'Export CSV'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-forest"
                            style={{ minHeight: 32, padding: '0 12px', fontSize: '0.76rem' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedJob(job);
                            }}
                          >
                            Inspect Errors
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Table Pagination Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderTop: '1px solid var(--border)',
            fontSize: '0.84rem',
            color: 'var(--muted)',
          }}
        >
          <span className="tabular">
            Page {page + 1} · Showing {jobs.length} {jobs.length === 1 ? 'job' : 'jobs'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn"
              style={{ minHeight: 34, padding: '0 14px', fontSize: '0.82rem' }}
              disabled={!overview?.hasNext}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* 488px Slide-Over Error Report Drawer */}
      {selectedJob && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Import error report for ${selectedJob.jobReference}`}
          onClick={() => setSelectedJob(null)}
        >
          <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            {/* Drawer Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 className="tabular" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
                    {selectedJob.jobReference}
                  </h2>
                  <StatusBadge status={selectedJob.status} />
                </div>
                <div
                  style={{
                    fontSize: '0.81rem',
                    color: 'var(--muted)',
                    marginTop: 4,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {selectedJob.fileName} ({formatBytes(selectedJob.fileSizeBytes)})
                </div>
              </div>

              <button
                type="button"
                className="icon-btn"
                aria-label="Close import error report"
                onClick={() => setSelectedJob(null)}
              >
                <X size={16} />
              </button>
            </div>

            {/* Job Failure Summary if present */}
            {selectedJob.failureSummary && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
                <strong>Failure Summary:</strong> {selectedJob.failureSummary}
              </div>
            )}

            {/* Timestamps Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 10,
                padding: 14,
                borderRadius: 12,
                background: 'var(--canvas)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
              }}
            >
              <div>
                <span style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>Created At</span>
                <strong className="tabular">{formatDateTime(selectedJob.createdAt)}</strong>
              </div>
              <div>
                <span style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>Started At</span>
                <strong className="tabular">
                  {selectedJob.startedAt ? formatDateTime(selectedJob.startedAt) : '—'}
                </strong>
              </div>
              <div>
                <span style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>Completed At</span>
                <strong className="tabular">
                  {selectedJob.completedAt ? formatDateTime(selectedJob.completedAt) : '—'}
                </strong>
              </div>
              <div>
                <span style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>Duration</span>
                <strong className="tabular">{formatDuration(selectedJob.durationMs)}</strong>
              </div>
            </div>

            {/* Visual Stacked Summary Bar: Succeeded vs Duplicates vs Validation Failed */}
            {(() => {
              const totalCounted =
                selectedJob.succeededRows + selectedJob.duplicateRows + selectedJob.failedRows;
              const denom = totalCounted > 0 ? totalCounted : 1;
              const succeededPct = (selectedJob.succeededRows / denom) * 100;
              const duplicatePct = (selectedJob.duplicateRows / denom) * 100;
              const failedPct = (selectedJob.failedRows / denom) * 100;

              return (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.79rem',
                      fontWeight: 600,
                      marginBottom: 8,
                    }}
                  >
                    <span>Outcome Breakdown</span>
                    <span className="tabular" style={{ color: 'var(--muted)' }}>
                      {formatNumber(selectedJob.processedRows)} / {formatNumber(selectedJob.totalRows)} rows
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      height: 10,
                      borderRadius: 999,
                      overflow: 'hidden',
                      background: '#e4ebe8',
                    }}
                    aria-label="Outcome distribution bar"
                  >
                    {selectedJob.succeededRows > 0 && (
                      <div
                        style={{ width: `${succeededPct}%`, background: '#16a34a' }}
                        title={`Succeeded: ${formatNumber(selectedJob.succeededRows)}`}
                      />
                    )}
                    {selectedJob.duplicateRows > 0 && (
                      <div
                        style={{ width: `${duplicatePct}%`, background: '#d97706' }}
                        title={`Duplicates: ${formatNumber(selectedJob.duplicateRows)}`}
                      />
                    )}
                    {selectedJob.failedRows > 0 && (
                      <div
                        style={{ width: `${failedPct}%`, background: '#dc2626' }}
                        title={`Validation Failed: ${formatNumber(selectedJob.failedRows)}`}
                      />
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 12,
                      marginTop: 9,
                      fontSize: '0.76rem',
                    }}
                  >
                    <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a' }} />
                      Succeeded: <strong>{formatNumber(selectedJob.succeededRows)}</strong>
                    </span>
                    <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706' }} />
                      Duplicates: <strong>{formatNumber(selectedJob.duplicateRows)}</strong>
                    </span>
                    <span className="tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc2626' }} />
                      Validation Failed: <strong>{formatNumber(selectedJob.failedRows)}</strong>
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Error Report Filters: Tabs + Search */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    { value: '', label: 'All Issues' },
                    { value: 'VALIDATION', label: 'Validation Errors' },
                    { value: 'DUPLICATE', label: 'Duplicates' },
                  ] as const
                ).map((tab) => {
                  const active = errorTypeFilter === tab.value;
                  return (
                    <button
                      key={tab.value || 'ALL'}
                      type="button"
                      className="filter-chip"
                      aria-pressed={active}
                      onClick={() => {
                        setErrorTypeFilter(tab.value);
                        setErrorPage(0);
                      }}
                      style={
                        active
                          ? {
                              background: 'var(--forest-800)',
                              borderColor: 'var(--forest-800)',
                              color: '#ffffff',
                            }
                          : undefined
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="search-box" style={{ width: '100%' }}>
                <Search size={15} className="search-lead" aria-hidden="true" />
                <label htmlFor="import-error-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                  Search error report
                </label>
                <input
                  id="import-error-search"
                  placeholder="Customer ID or reason..."
                  style={{ paddingRight: 14 }}
                  value={errorSearch}
                  onChange={(e) => {
                    setErrorSearch(e.target.value);
                    setErrorPage(0);
                  }}
                />
              </div>
            </div>

            {/* Paginated Error List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
              {errorLoadMsg && (
                <div
                  className="alert alert-error"
                  role="alert"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 0 }}
                >
                  <span>{errorLoadMsg}</span>
                  <button
                    type="button"
                    className="btn"
                    style={{ minHeight: 30, padding: '0 10px', fontSize: '0.75rem' }}
                    onClick={() => setErrorRetryTick((t) => t + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}

              {errorLoading && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="skeleton" style={{ height: 66 }} />
                  <div className="skeleton" style={{ height: 66 }} />
                  <div className="skeleton" style={{ height: 66 }} />
                </div>
              )}

              {!errorLoading && !errorLoadMsg && (errorData?.items.length ?? 0) === 0 && (
                <div
                  style={{
                    padding: '28px 16px',
                    textAlign: 'center',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    background: 'var(--canvas)',
                    color: 'var(--muted)',
                    fontSize: '0.84rem',
                  }}
                >
                  No matching error or duplicate records found for this filter.
                </div>
              )}

              {!errorLoading &&
                !errorLoadMsg &&
                errorData?.items.map((errRow) => {
                  const isExpanded = expandedErrorIds.has(errRow.id);
                  const isValidation = errRow.errorType === 'VALIDATION';
                  return (
                    <div
                      key={errRow.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: '1px solid var(--border)',
                        background: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className="tabular"
                            style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink)' }}
                          >
                            Row #{formatNumber(errRow.rowNumber)}
                          </span>
                          <span
                            className="pill"
                            style={{
                              padding: '2px 9px',
                              fontSize: '0.71rem',
                              background: isValidation ? 'var(--danger-bg)' : 'var(--warning-bg)',
                              color: isValidation ? 'var(--danger)' : 'var(--warning)',
                            }}
                          >
                            {errRow.errorType}
                          </span>
                        </div>

                        <span
                          className="tabular"
                          style={{ fontSize: '0.76rem', color: 'var(--muted)', fontWeight: 600 }}
                        >
                          {errRow.externalCustomerId || 'No Customer ID'}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.83rem', color: 'var(--ink-secondary)', lineHeight: 1.4 }}>
                        {errRow.errorMessage}
                      </div>

                      {errRow.rawRecord && (
                        <div>
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleRawRecord(errRow.id)}
                            style={{
                              border: 0,
                              background: 'transparent',
                              padding: '2px 0',
                              color: 'var(--forest-800)',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {isExpanded ? (
                              <ChevronDown size={13} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={13} aria-hidden="true" />
                            )}
                            Raw CSV Line
                          </button>

                          {isExpanded && (
                            <pre
                              style={{
                                margin: '6px 0 0',
                                padding: '8px 10px',
                                borderRadius: 8,
                                background: 'var(--canvas)',
                                border: '1px solid var(--border)',
                                fontSize: '0.73rem',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                color: 'var(--ink)',
                              }}
                            >
                              {errRow.rawRecord}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            {/* Drawer Pagination & Export Footer */}
            <div
              style={{
                marginTop: 'auto',
                paddingTop: 14,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {errorData && errorData.totalCount > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.79rem',
                    color: 'var(--muted)',
                  }}
                >
                  <span className="tabular">
                    Page {errorPage + 1} · {formatNumber(errorData.totalCount)} total issues
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: 30, padding: '0 11px', fontSize: '0.76rem' }}
                      disabled={errorPage === 0}
                      onClick={() => setErrorPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ minHeight: 30, padding: '0 11px', fontSize: '0.76rem' }}
                      disabled={!errorData.hasNext}
                      onClick={() => setErrorPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-forest"
                  style={{ flex: 1 }}
                  disabled={exportingErrors || (selectedJob.failedRows + selectedJob.duplicateRows === 0)}
                  onClick={handleDrawerExportErrors}
                >
                  {exportingErrors ? (
                    <Loader2 size={15} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Download size={15} aria-hidden="true" />
                  )}
                  {exportingErrors ? 'Exporting CSV...' : 'Export Error Report CSV'}
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={() => setSelectedJob(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
