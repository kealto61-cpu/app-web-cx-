export const specialistSchema=`
create table if not exists qx_specialist_offer(
 id text primary key, day text not null, room text not null, start_time text not null, end_time text not null,
 open boolean not null default true, created_by text not null, created_at timestamptz not null default now(),
 unique(day,room,start_time,end_time)
);
create table if not exists qx_specialist_bid(
 id text primary key, offer_id text not null references qx_specialist_offer(id), uid text not null,
 start_time text not null, end_time text not null, status text not null default 'PENDIENTE',
 slot_id text, submitted_at timestamptz not null default now(), decided_at timestamptz, decided_by text,
 reason text not null default ''
);
create index if not exists qx_specialist_offer_day_idx on qx_specialist_offer(day);
create index if not exists qx_specialist_bid_offer_idx on qx_specialist_bid(offer_id);
alter table qx_specialist_bid add column if not exists assigned_room text not null default '';
alter table qx_specialist_bid add column if not exists cancel_status text not null default '';
alter table qx_specialist_bid add column if not exists cancel_reason text not null default '';
alter table qx_specialist_bid add column if not exists cancel_requested_at timestamptz;
alter table qx_specialist_bid add column if not exists cancel_decided_at timestamptz;
alter table qx_specialist_bid add column if not exists cancel_decided_by text not null default '';
alter table qx_specialist_bid add column if not exists cancel_response text not null default '';
create index if not exists qx_specialist_bid_user_idx on qx_specialist_bid(uid);
`;
