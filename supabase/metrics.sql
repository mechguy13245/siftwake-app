-- Run once as the database owner. Set the new role's password separately.
-- Only non-identifying measurements belong here. No text or arbitrary metadata.
create role helion_intel_metrics login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 6;
create schema helion_intel_metrics;
revoke all on schema helion_intel_metrics from public;
grant usage on schema helion_intel_metrics to helion_intel_metrics;
create table helion_intel_metrics.runs (
  workspace_key text not null check (workspace_key ~ '^[a-f0-9]{64}$'),
  trace_id text not null check (trace_id ~ '^[a-f0-9]{32}$'),
  created_at timestamptz not null,
  duration_ms integer not null check (duration_ms >= 0),
  analysis_ms integer not null check (analysis_ms >= 0),
  validation_ms integer not null check (validation_ms >= 0),
  evaluation_ms integer not null check (evaluation_ms >= 0),
  records integer not null check (records >= 0),
  findings integer not null check (findings >= 0),
  citation_coverage double precision not null check (citation_coverage between 0 and 1),
  classified_share double precision not null check (classified_share between 0 and 1),
  counterpoint_share double precision not null check (counterpoint_share between 0 and 1),
  validation smallint not null check (validation in (0,1)),
  export_state text not null check (export_state in ('local','flushed','failed')),
  status text not null check (status in ('ok','error')),
  primary key (workspace_key, trace_id)
);
create index runs_recent on helion_intel_metrics.runs(workspace_key, created_at desc);
create index runs_expiry on helion_intel_metrics.runs(created_at);
revoke all on table helion_intel_metrics.runs from public, anon, authenticated, service_role;
alter table helion_intel_metrics.runs enable row level security;
grant select, insert, delete on helion_intel_metrics.runs to helion_intel_metrics;
create policy studio_read on helion_intel_metrics.runs for select to helion_intel_metrics using (true);
create policy studio_insert on helion_intel_metrics.runs for insert to helion_intel_metrics with check (created_at between now() - interval '30 days' and now() + interval '5 minutes');
create policy studio_expiry on helion_intel_metrics.runs for delete to helion_intel_metrics using (created_at < now() - interval '30 days');
alter role helion_intel_metrics set statement_timeout = '5s';
