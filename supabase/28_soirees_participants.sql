-- =====================================================================
--  LILLE IN LOVE — Les participants d'une soirée
--  À exécuter après 27_groupes_multiples.sql.
--
--  Le crush time n'a plus lieu. Les soirées, elles, continuent : il faut
--  pouvoir en créer une, y verser le fichier de ses participants, et
--  retrouver derrière chaque adresse la candidature qui va avec — sa
--  photo, son prénom, son âge, ses réponses.
--
--  Jusqu'ici cette liste n'existait que dans `lil_crush_participants`,
--  où chaque ligne portait un jeton, un lien personnel et des manches de
--  jeu. Générer tout cet attirail pour poser un nom sur une table n'a
--  plus de sens, et une liste de participants ne devrait pas disparaître
--  avec la fonctionnalité qui l'a vue naître. D'où une table à elle :
--  elle ne sait rien du jeu, et survivra à ce qui le remplacera.
--
--  `lil_crush_participants` n'est pas touchée : les soirées déjà jouées
--  gardent leurs matchs, et on peut encore les consulter.
--
--  Idempotent : relançable sans risque.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Les tranches d'âge que la soirée concerne
-- ---------------------------------------------------------------------
--  `age_min` / `age_max` disent l'écart annoncé sur l'invitation — 26 à
--  36 ans. Ils restent. Mais une soirée peut réunir deux tranches à la
--  fois, et c'est alors par tranche qu'on veut voir ses participants :
--  les 25-35 d'un côté, les 34-45 de l'autre, parce que ce sont deux
--  tables, deux ambiances, et parfois deux salles.
--
--  La forme est celle du formulaire depuis la migration 24 — « 25_35 » —
--  pour qu'une soirée et une candidature parlent la même langue : on
--  rapproche les deux sans rien traduire.
alter table public.lil_soirees
  add column if not exists tranches text[] not null default '{}';

comment on column public.lil_soirees.tranches is
  'Les tranches d''âge que la soirée concerne, au format « 25_35 ». Vide : la soirée ne se découpe pas, et ses participants s''affichent d''un seul tenant.';

-- ---------------------------------------------------------------------
-- 2. Les participants
-- ---------------------------------------------------------------------
create table if not exists public.lil_soiree_participants (
  id          uuid   primary key default gen_random_uuid(),
  soiree_id   uuid   not null references public.lil_soirees(id) on delete cascade,

  -- La candidature retrouvée sur l'adresse, quand il y en a une. C'est
  -- elle qui porte la photo, l'âge et les réponses : rien n'est recopié
  -- ici, pour que la fiche corrigée demain soit juste partout.
  -- `on delete set null` : une candidature effacée ne doit pas faire
  -- disparaître quelqu'un de la liste des gens attendus à la porte.
  member_id   uuid   references public.lil_members(id) on delete set null,

  -- L'adresse est ce qui fait la jointure, et ce qui reste quand il n'y
  -- a pas de candidature : un billet acheté par quelqu'un qui n'a jamais
  -- rempli le formulaire compte quand même comme un participant.
  email       citext not null,

  -- Ce que le fichier portait, pour les adresses inconnues de la base.
  -- Sur une adresse retrouvée, la candidature prime : elle a été remplie
  -- par l'intéressé, pas par la billetterie.
  first_name  text,
  last_name   text,
  birth_date  date,
  -- Un âge sans date de naissance : certains exports ne donnent que ça.
  -- On s'en sert à défaut de mieux, en sachant qu'il vaut pour le jour de
  -- l'export et non pour le soir de la soirée.
  age_saisi   smallint check (age_saisi between 18 and 120),

  -- Le rangement imposé à la main. Vide — le cas courant — veut dire
  -- « rangé automatiquement sur l'âge ». Rempli, il gagne : les tranches
  -- se chevauchent exprès, et à 34 ans les deux colonnes se défendent.
  tranche     text,

  -- Par quelle porte la personne est entrée dans la soirée.
  source      text   not null default 'csv'
                check (source in ('csv', 'liste', 'main')),

  created_at  timestamptz not null default now(),

  -- Deux billets achetés du même compte ne font pas deux participants.
  constraint lil_soiree_participants_une_fois unique (soiree_id, email)
);

comment on table public.lil_soiree_participants is
  'Les personnes attendues à une soirée. L''adresse fait la jointure avec les candidatures : tout le reste — photo, âge, réponses — est lu dans la fiche, jamais recopié ici.';

comment on column public.lil_soiree_participants.tranche is
  'Rangement forcé par le curateur. Vide : la personne est rangée automatiquement sur son âge. Une valeur que la soirée ne porte plus est ignorée.';

create index if not exists lil_soiree_participants_soiree_idx
  on public.lil_soiree_participants (soiree_id);

-- On remonte aussi dans l'autre sens : « à quelles soirées cette
-- candidature est-elle déjà attendue ? », posée sur chaque fiche.
create index if not exists lil_soiree_participants_member_idx
  on public.lil_soiree_participants (member_id)
  where member_id is not null;

-- Fermée côté client, comme le reste : seul le serveur y accède.
alter table public.lil_soiree_participants enable row level security;

-- ---------------------------------------------------------------------
-- 3. Vérification
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lil_soirees'
      and column_name = 'tranches'
  ) then
    raise exception 'La colonne lil_soirees.tranches est absente.';
  end if;

  raise notice 'Les soirées portent leurs tranches, et leurs participants ont une table.';
end $$;
