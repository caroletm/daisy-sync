--Seed data: one pottery course with one Saturday slot (8 seats)

insert into courses (type, title, duration_minutes)
values ('pottery', 'Tour de potier débutant', 120);

insert into slots (course_id, starts_at, capacity)
values ((select id from courses where title = 'Tour de potier débutant'), '2027-01-16T14:00:00+01:00', 8);

insert into partner_sessions (slot_id, partner, session_id, external_ref)
values (
  (select id from slots where starts_at = '2027-01-16T14:00:00+01:00'),
  'artisia',
  'art_ses_8812',
  'daisy_slot_754fc7eb-1578-4eb0-abb2-d18d7b2456d5'
);