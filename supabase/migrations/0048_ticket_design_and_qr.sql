-- Ticket design: artists can upload a full ticket artwork for their show.
-- When set, Preem renders the ticket using the artist's design as the
-- background and overlays the ticket code + QR code on top. When unset,
-- Preem falls back to a minimal generated ticket.
alter table public.shows
  add column if not exists ticket_design_path text;

comment on column public.shows.ticket_design_path is
  'Optional artist-uploaded full ticket design used as the ticket background.';

-- RLS follows the show: artists manage their own shows' ticket design.
-- (The shows table's existing "artist can update own shows" policy covers
-- this column since it's part of the shows row.)

-- Ticket scan tracking: when an artist verifies a ticket at the venue door,
-- we record the timestamp so duplicate scans are caught.
alter table public.show_tickets
  add column if not exists scanned_at timestamptz;

comment on column public.show_tickets.scanned_at is
  'Timestamp when the ticket was scanned at the venue door. Null = not yet scanned.';
