create or replace function public.finaliser_role_collaborateur(p_user_uuid uuid)
returns table (
    user_uuid uuid,
    assigned_role text,
    email_confirmed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    if (auth.jwt() ->> 'role') is distinct from 'rh' then
        raise exception 'Seul un utilisateur RH peut finaliser un compte.'
            using errcode = '42501';
    end if;

    if p_user_uuid is null then
        raise exception 'Identifiant de compte manquant.'
            using errcode = '22023';
    end if;

    update auth.users as u
    set role = 'collaborateur'
    where u.id = p_user_uuid
      and u.role = 'authenticated';

    if found then
        return query
        select u.id, u.role::text, u.email_confirmed_at
        from auth.users as u
        where u.id = p_user_uuid;
        return;
    end if;

    return query
    select u.id, u.role::text, u.email_confirmed_at
    from auth.users as u
    where u.id = p_user_uuid
      and u.role = 'collaborateur';

    if found then
        return;
    end if;

    raise exception 'Le compte est introuvable ou ne peut pas être finalisé.'
        using errcode = '22023';
end;
$$;

revoke all on function public.finaliser_role_collaborateur(uuid) from public, anon;
revoke all on function public.finaliser_role_collaborateur(uuid) from authenticated;
grant execute on function public.finaliser_role_collaborateur(uuid) to authenticated;

revoke all on function public.definir_role_collaborateur(uuid) from public, anon;
revoke all on function public.definir_role_collaborateur(uuid) from authenticated;

do $$
begin
    if exists (select 1 from pg_roles where rolname = 'rh') then
        execute
            'grant execute on function public.finaliser_role_collaborateur(uuid) to rh';
        execute
            'grant execute on function public.definir_role_collaborateur(uuid) to rh';
    end if;
end;
$$;
