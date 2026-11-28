-- Drop lifecycle: add archived status + archived_at timestamp.
-- Unpublish = published -> draft (reversible, buyers keep access via purchases).
-- Archive = any -> archived (hidden publicly, data preserved, restorable).
-- Delete = hard delete, but only allowed by API when there are zero purchases.

-- Widen status CHECK to include 'archived'.
alter table public.drops drop constraint if exists drops_status_check;
alter table public.drops add constraint drops_status_check
  check (status in ('draft', 'published', 'archived'));

-- Timestamp for when a drop was archived.
alter table public.drops
  add column if not exists archived_at timestamptz;

comment on column public.drops.archived_at is
  'When the drop was archived. Null = not archived.';

-- Index for efficient filtering by status.
create index if not exists idx_drops_status on public.drops (status);
