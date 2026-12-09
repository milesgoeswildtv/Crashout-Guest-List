-- A presentation snapshot, never read by combat or entitlement checks.
create table match_armory (
 fight_id text references fights(id) on delete cascade,
 side text check(side in ('a','b')),
 appearance text not null,
 primary key(fight_id,side)
);
