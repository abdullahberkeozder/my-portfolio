begin;
create temporary table p1_admin_requests(id uuid primary key) on commit drop;
insert into p1_admin_requests(id) select distinct request_id from public.quotes where note like 'P1 ADMIN DISPUTE %';
insert into p1_admin_requests(id)
select r.id from public.service_requests r join auth.users u on u.id=r.customer_id
where u.email='u3-customer@orkestra.example' and r.idempotency_key='22813d62-aeb2-4fe1-94a0-337c8cc3f045'
on conflict do nothing;
create temporary table p1_admin_jobs on commit drop as select id from public.jobs where request_id in(select id from p1_admin_requests);
create temporary table p1_admin_disputes on commit drop as select id from public.dispute_cases where job_id in(select id from p1_admin_jobs);

set local session_replication_role=replica;
delete from public.notification_outbox where event_id in(select id from public.job_events where job_id in(select id from p1_admin_jobs));
delete from public.dispute_events where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_evidence where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_statements where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_internal_notes where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_decisions where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_appeals where dispute_id in(select id from p1_admin_disputes);
delete from public.tradesperson_sanctions where dispute_id in(select id from p1_admin_disputes);
delete from public.dispute_cases where id in(select id from p1_admin_disputes);
delete from public.job_events where job_id in(select id from p1_admin_jobs);
delete from public.job_messages where job_id in(select id from p1_admin_jobs);
delete from public.inspection_appointments where job_id in(select id from p1_admin_jobs);
delete from public.scope_changes where job_id in(select id from p1_admin_jobs);
delete from public.job_addresses where job_id in(select id from p1_admin_jobs);
delete from public.work_log_entries where job_id in(select id from p1_admin_jobs);
delete from public.job_acceptances where job_id in(select id from p1_admin_jobs);
delete from public.reviews where job_id in(select id from p1_admin_jobs);
delete from public.workmanship_certificates where job_id in(select id from p1_admin_jobs);
delete from public.jobs where id in(select id from p1_admin_jobs);
delete from public.quote_revision_requests where quote_id in(select id from public.quotes where request_id in(select id from p1_admin_requests));
delete from public.quotes where request_id in(select id from p1_admin_requests);
set local session_replication_role=origin;
delete from public.request_conversation_messages where conversation_id in(select id from public.request_conversations where request_id in(select id from p1_admin_requests));
delete from public.request_conversations where request_id in(select id from p1_admin_requests);
delete from public.request_invitation_events where request_id in(select id from p1_admin_requests);
delete from public.request_invitations where request_id in(select id from p1_admin_requests);
delete from public.request_matches where request_id in(select id from p1_admin_requests);
delete from public.matching_runs where request_id in(select id from p1_admin_requests);
delete from public.service_requests where id in(select id from p1_admin_requests);
commit;
select 'P1 admin dispute fixtures cleaned' as result;
