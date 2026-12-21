-- Civic Connect application catalogue. This migration adds no routing mappings.
do $$
declare
  entry record;
begin
  lock table public.complaint_categories in share row exclusive mode;
  for entry in select * from (values
    ('Roads & Potholes', 'roads-potholes', 'Damaged roads, potholes, broken pavements, and related road surface issues.'),
    ('Garbage & Waste Management', 'garbage-waste-management', 'Uncollected garbage, illegal dumping, overflowing waste containers, and waste management issues.'),
    ('Streetlights', 'streetlights', 'Non-functional, damaged, or malfunctioning public streetlights.'),
    ('Water Supply', 'water-supply', 'Water leakage, damaged pipelines, and public water supply issues.'),
    ('Drainage & Sewage', 'drainage-sewage', 'Blocked drains, sewage overflow, and damaged drainage infrastructure.'),
    ('Public Infrastructure', 'public-infrastructure', 'Damaged public facilities, structures, footpaths, and civic infrastructure.'),
    ('Traffic & Road Safety', 'traffic-road-safety', 'Damaged traffic signals, road signage, and public road safety infrastructure.'),
    ('Sanitation & Public Hygiene', 'sanitation-public-hygiene', 'Unhygienic public areas, sanitation facilities, and public cleanliness issues.'),
    ('Parks & Public Spaces', 'parks-public-spaces', 'Damaged parks, playgrounds, gardens, and public recreational amenities.'),
    ('Electrical Infrastructure', 'electrical-infrastructure', 'Damaged electrical poles, exposed public electrical infrastructure, and related civic electrical hazards.'),
    ('Environmental Issues', 'environmental-issues', 'Public pollution, environmental damage, and other local environmental concerns.'),
    ('Other Civic Issues', 'other-civic-issues', 'Civic issues that do not fall within the other approved categories.')
  ) as approved(name, slug, description)
  loop
    if exists (
      select 1 from public.complaint_categories c
      where (c.slug = entry.slug and c.name <> entry.name)
        or (lower(btrim(c.name)) = lower(entry.name) and c.slug <> entry.slug)
    ) then
      raise exception 'Existing complaint category conflicts with approved slug %', entry.slug;
    end if;

    insert into public.complaint_categories (name, slug, description, is_active)
    values (entry.name, entry.slug, entry.description, true)
    on conflict (slug) do update
      set description = excluded.description, is_active = true
    where public.complaint_categories.description is distinct from excluded.description
      or not public.complaint_categories.is_active;
  end loop;
end $$;
