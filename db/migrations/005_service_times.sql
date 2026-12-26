-- The times the community gave, and vessel washing as one service: 2 devotees a day (D1, D2) and a third on Sundays.
alter table services add column sunday_people int check (sunday_people between 1 and 20); -- null = same as other days

update services set start_time = '16:30' where name = 'Evening offering' and start_time is null;
update services set name = 'Vessel washing', start_time = '20:00', people = 2, sunday_people = 3 where name = 'Vessel washing D1';
update services set active = false where name in ('Vessel washing D2', 'Vessel washing D3');
delete from services v where name in ('Vessel washing D2', 'Vessel washing D3') and not exists (select 1 from service_slots s where s.service_id = v.id);
update services set name = 'Temple mopping + brooming', start_time = coalesce(start_time, '20:45') where name = 'Temple mopping + brooming D1';
