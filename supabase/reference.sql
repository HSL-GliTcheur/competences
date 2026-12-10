-- Inventaire de métadonnées uniquement. À exécuter dans un environnement autorisé.
-- Ne retourne aucune ligne métier. Exécuter les blocs séparément dans le SQL Editor.

-- 1. Colonnes des tables consultées par le front, y compris les métadonnées Auth.
select
    c.table_schema,
    c.table_name,
    c.ordinal_position,
    c.column_name,
    c.data_type,
    c.udt_name,
    c.is_nullable,
    c.column_default,
    c.is_identity,
    c.is_generated
from information_schema.columns c
where (c.table_schema = 'public'
       and c.table_name in ('categorie', 'competence', 'situation', 'valider'))
   or (c.table_schema = 'auth' and c.table_name = 'users')
order by c.table_schema, c.table_name, c.ordinal_position;

-- 2. Contraintes, indexes et activation RLS des tables métier/Auth.
select
    n.nspname as table_schema,
    c.relname as table_name,
    c.relrowsecurity as rls_enabled,
    c.relforcerowsecurity as rls_forced,
    con.conname as constraint_name,
    con.contype as constraint_type,
    pg_get_constraintdef(con.oid, true) as definition
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_constraint con on con.conrelid = c.oid
where (
      (n.nspname = 'public' and c.relname in ('categorie', 'competence', 'situation', 'valider'))
      or (n.nspname = 'auth' and c.relname = 'users')
  )
  and c.relkind in ('r', 'p')
order by c.relname, con.contype, con.conname;

select schemaname, tablename, indexname, indexdef
from pg_indexes
where (schemaname = 'public' and tablename in ('categorie', 'competence', 'situation', 'valider'))
   or (schemaname = 'auth' and tablename = 'users')
order by tablename, indexname;

-- 3. Politiques RLS. L'absence de ligne pour une table est un résultat à documenter.
select
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual as using_expression,
    with_check
from pg_policies
where (schemaname = 'public' and tablename in ('categorie', 'competence', 'situation', 'valider'))
   or (schemaname = 'auth' and tablename = 'users')
order by tablename, policyname;

-- 4. Déclencheurs applicatifs et fonctions exécutées.
select
    trigger_schema,
    event_object_schema as table_schema,
    event_object_table as table_name,
    trigger_name,
    action_timing,
    event_manipulation,
    action_orientation,
    action_condition,
    action_statement,
    pg_get_triggerdef(t.oid, true) as trigger_definition,
    p.oid::regprocedure as trigger_function,
    pg_get_functiondef(p.oid) as function_definition
from information_schema.triggers info
join pg_namespace n on n.nspname = info.event_object_schema
join pg_class c on c.relnamespace = n.oid and c.relname = info.event_object_table
join pg_trigger t on t.tgrelid = c.oid and t.tgname = info.trigger_name
join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal
  and info.event_object_schema in ('public', 'auth')
order by table_schema, table_name, trigger_name;

-- 5. Privilèges de tables/colonnes et rôles PostgreSQL (sans informations d'authentification).
select grantee, table_schema, table_name, privilege_type, is_grantable
from information_schema.role_table_grants
where (table_schema = 'public' and table_name in ('categorie', 'competence', 'situation', 'valider'))
   or (table_schema = 'auth' and table_name = 'users')
order by table_name, grantee, privilege_type;

select grantee, table_schema, table_name, column_name, privilege_type, is_grantable
from information_schema.column_privileges
where (table_schema = 'public' and table_name in ('categorie', 'competence', 'situation', 'valider'))
   or (table_schema = 'auth' and table_name = 'users')
order by table_name, grantee, column_name, privilege_type;

select
    rolname,
    rolsuper,
    rolinherit,
    rolcreaterole,
    rolcreatedb,
    rolcanlogin,
    rolbypassrls
from pg_roles
order by rolname;

select
    member_role.rolname as member,
    granted_role.rolname as granted_role,
    grantor_role.rolname as grantor,
    membership.admin_option
from pg_auth_members membership
join pg_roles member_role on member_role.oid = membership.member
join pg_roles granted_role on granted_role.oid = membership.roleid
join pg_roles grantor_role on grantor_role.oid = membership.grantor
order by member, granted_role;

-- 6. RPC effectivement appelées par le front : signatures, options de sécurité,
-- définitions et droits EXECUTE effectifs des rôles habituels/personnalisés.
with frontend_rpc(function_name) as (
    values
        ('get_collaborators_count'),
        ('get_competences_stats'),
        ('get_active_collaborators'),
        ('get_collaborators'),
        ('get_collaborator_profile'),
        ('get_collaborator_realizations'),
        ('get_collaborator_competences'),
        ('get_collaborateurs_competences'),
        ('get_skills_summary'),
        ('creer_realisation_atomique'),
        ('modifier_realisation_atomique'),
        ('supprimer_realisation_atomique'),
        ('definir_role_collaborateur'),
        ('finaliser_role_collaborateur'),
        ('export_portfolio')
)
select
    n.nspname as function_schema,
    p.oid::regprocedure as signature,
    pg_get_function_arguments(p.oid) as arguments,
    pg_get_function_result(p.oid) as result_type,
    l.lanname as language,
    p.prosecdef as security_definer,
    p.proconfig as function_settings,
    pg_get_functiondef(p.oid) as definition,
    r.rolname as database_role,
    has_function_privilege(r.oid, p.oid, 'EXECUTE') as can_execute
from frontend_rpc requested
left join pg_proc p
    on p.proname = requested.function_name
   and p.pronamespace in (
       select oid from pg_namespace where nspname in ('public', 'auth')
   )
left join pg_namespace n on n.oid = p.pronamespace
left join pg_language l on l.oid = p.prolang
cross join pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role', 'collaborateur', 'rh')
order by requested.function_name, p.oid::regprocedure, r.rolname;
