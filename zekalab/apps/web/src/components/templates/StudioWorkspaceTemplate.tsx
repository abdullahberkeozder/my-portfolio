import type * as React from 'react';

export interface StudioWorkspaceTemplateProps {
  title: string;
  subtitle: string;
  telemetry: React.ReactNode;
  alert?: React.ReactNode;
  pipelinePanel: React.ReactNode;
  reviewQueue: React.ReactNode;
  runsTable: React.ReactNode;
  calibrationPanel?: React.ReactNode;
  drawer?: React.ReactNode;
  dialog?: React.ReactNode;
}

export function StudioWorkspaceTemplate({
  title,
  subtitle,
  telemetry,
  alert,
  pipelinePanel,
  reviewQueue,
  runsTable,
  calibrationPanel,
  drawer,
  dialog,
}: StudioWorkspaceTemplateProps) {
  return (
    <div className="mx-auto max-w-[1040px] space-y-6 pb-8">
      <header className="border-b border-[var(--border-hairline)] pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">{title}</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{subtitle}</p>
      </header>

      <div className="surface-card grid grid-cols-2 divide-x divide-y divide-[var(--border-hairline)] overflow-hidden lg:grid-cols-4 lg:divide-y-0">
        {telemetry}
      </div>

      {alert}

      <section className="surface-card overflow-hidden">{pipelinePanel}</section>

      {reviewQueue}

      {runsTable}

      {calibrationPanel}

      {drawer}

      {dialog}
    </div>
  );
}
