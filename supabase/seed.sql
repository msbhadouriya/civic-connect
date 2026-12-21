-- Development only. These are examples without official boundaries or contact details.
insert into public.complaint_categories (name, slug, icon) values
  ('Roads', 'roads', 'route'),
  ('Sanitation', 'sanitation', 'trash-2'),
  ('Streetlights', 'streetlights', 'lightbulb'),
  ('Drainage', 'drainage', 'waves'),
  ('Water', 'water', 'droplet')
on conflict (slug) do nothing;

insert into public.jurisdictions (id, name, jurisdiction_type, state, district, city, ward_number)
values ('00000000-0000-4000-8000-000000000101', 'Demo Bhopal Municipal Area', 'municipality', 'Madhya Pradesh', 'Bhopal', 'Bhopal', null)
on conflict (id) do nothing;

insert into public.jurisdictions (id, name, jurisdiction_type, city, ward_number, parent_jurisdiction_id)
values ('00000000-0000-4000-8000-000000000102', 'Fictional Demo Ward A', 'ward', 'Bhopal', 'DEMO-A', '00000000-0000-4000-8000-000000000101')
on conflict (id) do nothing;

insert into public.departments (name, department_code, description, jurisdiction_id)
select name, code, 'Fictional development department', '00000000-0000-4000-8000-000000000101'::uuid
from (values
  ('Public Works Department', 'DEMO-ROADS'),
  ('Solid Waste Management', 'DEMO-SANITATION'),
  ('Electrical Department', 'DEMO-STREETLIGHTS'),
  ('Drainage Department', 'DEMO-DRAINAGE'),
  ('Water Supply Department', 'DEMO-WATER')
) as examples(name, code)
on conflict (jurisdiction_id, department_code) do nothing;
