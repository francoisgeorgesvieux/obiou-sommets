-- Public read model of Obiou Sommets (docs/05, « Ce qui est public : les vues SQL »).
--
-- The public site and the public MCP read these views, never Directus nor the tables. They live in
-- their own schema, `site`, which Directus does not introspect. The cms entrypoint drops the schema
-- before `directus schema apply` (a view would block a column change) and runs this file right
-- after, in one transaction. The contract test (apps/cms/db/test) runs it against the snapshot.
--
-- Rules:
-- - only published content (`statut = 'publie'`), and only published translations (a translation
--   without `statut` counts as published, the Directus default of docs/05);
-- - one row per content and per language: every view has a `langue` column;
-- - never a private field: gpx_source, gpx_brut, anomalies, calcule_le, the pipeline options
--   (masquer_extremites, zone_masquee_m, source_altitude_forcee), user_* fields, signalements,
--   raw counters. The contract test lists the columns of every view;
-- - views run with their owner's rights: the `site_lecture` role reads them without any right on
--   the tables.

create schema site;

-- Zones and massifs. Names fall back to French: massifs keep their proper name in every language.
create view site.public_regions as
select
  r.id,
  l.code as langue,
  r.slug,
  r.niveau,
  r.parent as parent_id,
  r.sort,
  coalesce(t.nom, fr.nom) as nom,
  t.description
from public.regions r
cross join public.languages l
left join public.regions_translations t
  on t.regions_id = r.id and t.languages_code = l.code and coalesce(t.statut, 'publie') = 'publie'
left join public.regions_translations fr
  on fr.regions_id = r.id and fr.languages_code = 'fr';

-- Published routes, with or without a summit (fiche 01). Region, country and base map come from
-- the route when set, otherwise from its first published summit; `auto` resolves to IGN in France
-- and to the outdoor map elsewhere (D9).
create view site.public_itineraires as
with premier_sommet as (
  select distinct on (lis.itineraires_id)
    lis.itineraires_id, s.region, s.pays, s.fond_carte
  from public.itineraires_sommets lis
  join public.sommets s on s.id = lis.sommets_id and s.statut = 'publie'
  order by lis.itineraires_id, lis.sort nulls last, lis.id
),
derniere_sortie as (
  -- Public outings only: a private one must not leak its date.
  select itineraire, max(date) as date
  from public.sorties
  where publique
  group by itineraire
),
resolu as (
  select
    i.*,
    coalesce(i.region, ps.region) as region_resolue,
    coalesce(i.pays, ps.pays) as pays_resolu,
    coalesce(nullif(i.fond_carte, 'auto'), nullif(ps.fond_carte, 'auto'), 'auto') as fond_choisi,
    ds.date as derniere_sortie
  from public.itineraires i
  left join premier_sommet ps on ps.itineraires_id = i.id
  left join derniere_sortie ds on ds.itineraire = i.id
  where i.statut = 'publie'
)
select
  i.id,
  t.languages_code as langue,
  t.slug,
  t.nom,
  t.description,
  t.points_vigilance,
  t.equipement,
  t.reglementation,
  i.categorie,
  i.type,
  i.cotation,
  i.region_resolue as region_id,
  i.pays_resolu as pays,
  case
    when i.fond_choisi <> 'auto' then i.fond_choisi
    when i.pays_resolu = 'FR' then 'ign'
    else 'outdoor'
  end as fond_carte,
  i.point_depart as point_depart_id,
  i.point_arrivee as point_arrivee_id,
  i.mois_praticables,
  coalesce(i.reservation_requise, false) as reservation_requise,
  i.distance_m,
  i.denivele_pos_m,
  i.denivele_neg_m,
  i.altitude_min_m,
  i.altitude_max_m,
  coalesce(i.duree_estimee_min, i.duree_calculee_min) as duree_min,
  i.effort_km,
  i.profil,
  i.trace_simplifiee as trace,
  i.derniere_sortie,
  -- greatest() skips nulls: the most recent of the last outing and the manual check.
  greatest(i.derniere_sortie, i.verifie_le) as verifie_le,
  exists (
    select 1
    from public.points_depart_translations pt
    where pt.points_depart_id = i.point_depart
      and pt.languages_code = t.languages_code
      and coalesce(pt.statut, 'publie') = 'publie'
      and nullif(btrim(pt.transport_commun), '') is not null
  ) as transport_commun,
  i.date_publication
from resolu i
join public.itineraires_translations t
  on t.itineraires_id = i.id and coalesce(t.statut, 'publie') = 'publie';

-- The summits of a route, in order (a traverse has several). Published summits only.
create view site.public_itineraires_sommets as
select
  lis.itineraires_id as itineraire_id,
  row_number() over (partition by lis.itineraires_id order by lis.sort nulls last, lis.id)::int as ordre,
  s.id as sommet_id,
  s.slug,
  s.nom,
  s.nom_local,
  s.altitude_m,
  s.pays,
  s.region as region_id,
  s.position
from public.itineraires_sommets lis
join public.itineraires i on i.id = lis.itineraires_id and i.statut = 'publie'
join public.sommets s on s.id = lis.sommets_id and s.statut = 'publie';

-- Stages, with where they start and end along the route. The end comes from `position_fin`
-- projected on the full trace and scaled to the computed distance, so it follows a new GPX. Each
-- end is searched after the previous one: on a loop, the last stage ends where the route started,
-- and a plain projection would put it at km 0.
create view site.public_etapes as
with recursive ordonnees as (
  select
    e.id,
    e.itineraire,
    e.position_fin,
    i.trace,
    i.distance_m,
    row_number() over (partition by e.itineraire order by e.sort nulls last, e.id) as n
  from public.etapes e
  join public.itineraires i on i.id = e.itineraire and i.statut = 'publie'
),
fin (id, itineraire, n, fraction, plancher) as (
  select o.id, o.itineraire, o.n, f.fraction, coalesce(f.fraction, 0)
  from ordonnees o
  cross join lateral (
    select case when o.position_fin is not null and o.trace is not null
      then public.st_linelocatepoint(o.trace, o.position_fin) end as fraction
  ) f
  where o.n = 1
  union all
  select o.id, o.itineraire, o.n, f.fraction, coalesce(f.fraction, p.plancher)
  from fin p
  join ordonnees o on o.itineraire = p.itineraire and o.n = p.n + 1
  cross join lateral (
    select case
      when o.position_fin is null or o.trace is null then null
      when p.plancher >= 1 then 1
      else p.plancher + (1 - p.plancher)
        * public.st_linelocatepoint(public.st_linesubstring(o.trace, p.plancher, 1), o.position_fin)
    end as fraction
  ) f
)
select
  e.id,
  e.itineraire as itineraire_id,
  t.languages_code as langue,
  f.n::int as ordre,
  t.titre,
  t.texte,
  lag(fin_m, 1, 0) over (partition by e.itineraire, t.languages_code order by f.n) as distance_debut_m,
  fin_m as distance_fin_m
from fin f
join ordonnees e on e.id = f.id
cross join lateral (select round(f.fraction * e.distance_m)::int as fin_m) m
join public.etapes_translations t
  on t.etapes_id = f.id and coalesce(t.statut, 'publie') = 'publie';

-- Points of interest of a route, with their distance along it (never stored, docs/05).
create view site.public_itineraires_poi as
select
  ip.itineraires_id as itineraire_id,
  p.id,
  l.code as langue,
  p.type,
  p.nom,
  p.altitude_m,
  p.lien,
  t.description,
  p.position,
  case
    when i.trace is not null and i.distance_m is not null
      then round(public.st_linelocatepoint(i.trace, p.position) * i.distance_m)::int
  end as distance_m
from public.itineraires_poi ip
join public.itineraires i on i.id = ip.itineraires_id and i.statut = 'publie'
join public.poi p on p.id = ip.poi_id
cross join public.languages l
left join public.poi_translations t
  on t.poi_id = p.id and t.languages_code = l.code and coalesce(t.statut, 'publie') = 'publie'
where p.position is not null;

-- Starting points: public once a published route uses them.
create view site.public_points_depart as
select
  pd.id,
  l.code as langue,
  t.nom,
  pd.altitude_m,
  pd.commune,
  t.acces_routier,
  t.parking,
  t.transport_commun,
  pd.position
from public.points_depart pd
cross join public.languages l
left join public.points_depart_translations t
  on t.points_depart_id = pd.id and t.languages_code = l.code and coalesce(t.statut, 'publie') = 'publie'
where exists (
  select 1 from public.itineraires i
  where i.statut = 'publie' and pd.id in (i.point_depart, i.point_arrivee)
);

-- Outings marked public, without any GPX (decision of 18 September, question 1).
create view site.public_sorties as
select
  s.id,
  s.itineraire as itineraire_id,
  l.code as langue,
  s.date,
  s.heure_depart,
  s.duree_marche_min,
  t.conditions,
  t.recit
from public.sorties s
join public.itineraires i on i.id = s.itineraire and i.statut = 'publie'
cross join public.languages l
left join public.sorties_translations t
  on t.sorties_id = s.id and t.languages_code = l.code and coalesce(t.statut, 'publie') = 'publie'
where s.publique and s.date is not null;

-- Generated files of a route (one per format). `fichier` is the Directus file the site serves.
create view site.public_exports as
select
  x.itineraire as itineraire_id,
  x.format,
  x.fichier,
  x.taille_octets,
  x.sha256,
  x.genere_le
from public.exports x
join public.itineraires i on i.id = x.itineraire and i.statut = 'publie'
where x.fichier is not null;

-- The site reads as this role: the views, nothing else.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'site_lecture') then
    create role site_lecture nologin;
  end if;
end
$$;

-- The site connects with the same Postgres user as Directus and switches to this role in each
-- read (`set local role site_lecture`): that user has to be a member of it.
grant site_lecture to current_user;
grant usage on schema site to site_lecture;
grant select on all tables in schema site to site_lecture;
