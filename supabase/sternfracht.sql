-- Spielstände des Weltraum-Spiels "Sternfracht" im Familien-Konto
--
-- Auszuführen im Supabase-Dashboard unter "SQL Editor" > "New query" > "Run".
--
-- Legt genau EINE neue Tabelle an und fasst keine andere an: 'todos' und die
-- Tabellen der Lernkarten kommen hier nicht vor. Das Skript ist wiederholbar,
-- vorhandene Spielstände bleiben beim zweiten Lauf erhalten.
--
-- Regel in einem Satz: Jeder sieht und ändert nur die eigenen Spielstände.
-- Ohne Login ist die Tabelle komplett dicht.

-- 1. Tabelle. Eine Zeile je Firma (= Partie) und Person.
-- 'daten' ist der gepackte Stand als Text (rund 50 bis 200 KB), der Rest steht
-- daneben, damit das Titelbild die Liste zeigen kann, ohne alles zu laden.
create table if not exists public.sternfracht_staende (
    user_id      uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    partie       text        not null check (partie ~ '^[a-z0-9]{6,24}$'),
    titel        text        not null check (char_length(titel) between 1 and 60),
    farbe        integer     not null default 0 check (farbe between 0 and 16777215),
    haerte       text        not null default 'normal' check (char_length(haerte) <= 20),
    wert         bigint      not null default 0,
    spielzeit    bigint      not null default 0,
    version      integer     not null default 1,
    geraet       text        not null default '' check (char_length(geraet) <= 60),
    fassung      bigint      not null default 1,
    aktualisiert timestamptz not null default now(),
    daten        text        not null check (char_length(daten) between 2 and 2000000),
    primary key (user_id, partie)
);

-- 2. Die Datenbank zählt mit, nicht das Gerät.
-- Bei jedem Schreiben steigt 'fassung' um eins. Das Spiel schreibt nur, wenn
-- dort noch die Fassung liegt, die dieses Gerät zuletzt gesehen hat. So
-- überschreibt kein Gerät heimlich, was auf einem anderen weitergespielt wurde.
create or replace function public.sternfracht_fassung()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        new.fassung := 1;
    else
        new.fassung := old.fassung + 1;
    end if;
    new.aktualisiert := clock_timestamp();
    return new;
end;
$$;

-- Die Funktion gehört nur zum Trigger, niemand soll sie von außen aufrufen.
revoke all on function public.sternfracht_fassung() from public, anon, authenticated;

drop trigger if exists sternfracht_fassung on public.sternfracht_staende;
create trigger sternfracht_fassung
    before insert or update on public.sternfracht_staende
    for each row execute function public.sternfracht_fassung();

-- 3. Row Level Security einschalten.
alter table public.sternfracht_staende enable row level security;

-- 4. Alle vorhandenen Policies DIESER Tabelle entfernen, dann neu anlegen.
-- Policies sind ODER-verknüpft: Eine einzige offene Regel würde alles
-- Folgende aushebeln (genau das war bei 'todos' schon einmal der Fall).
do $$
declare
    p record;
begin
    for p in select policyname from pg_policies
             where schemaname = 'public' and tablename = 'sternfracht_staende'
    loop
        execute format('drop policy %I on public.sternfracht_staende', p.policyname);
    end loop;
end $$;

create policy "Eigene Staende lesen"
    on public.sternfracht_staende for select
    to authenticated
    using (user_id = (select auth.uid()));

create policy "Eigene Staende anlegen"
    on public.sternfracht_staende for insert
    to authenticated
    with check (user_id = (select auth.uid()));

create policy "Eigene Staende aendern"
    on public.sternfracht_staende for update
    to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

create policy "Eigene Staende loeschen"
    on public.sternfracht_staende for delete
    to authenticated
    using (user_id = (select auth.uid()));

-- 5. Doppelt genäht: Ohne Login gibt es nicht einmal die Tabellenrechte.
revoke all on table public.sternfracht_staende from anon;
revoke all on table public.sternfracht_staende from authenticated;
grant select, insert, update, delete on table public.sternfracht_staende to authenticated;

-- 6. Kontrolle. Erwartet: rls_aktiv = true, GENAU vier Policies, alle mit der
-- Rolle {authenticated}. Taucht irgendwo {public} oder {anon} auf, stimmt
-- etwas nicht.
select relrowsecurity as rls_aktiv from pg_class where oid = 'public.sternfracht_staende'::regclass;
select policyname, cmd, roles, qual, with_check from pg_policies where tablename = 'sternfracht_staende';
