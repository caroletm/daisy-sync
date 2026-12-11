--Seed data: one pottery course with one Saturday slot (8 seats)

insert into courses (type, title, duration_minutes)
values ('pottery', 'Tour de potier débutant', 120);

insert into slots (course_id, starts_at, capacity)
values ((select id from courses where title = 'Tour de potier débutant'), '2027-01-16T14:00:00+01:00', 8);