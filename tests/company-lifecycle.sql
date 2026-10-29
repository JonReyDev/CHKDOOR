-- Run in a transaction after company_lifecycle.sql, then roll back.
do $$
declare owner_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); empty_id uuid:=gen_random_uuid(); used_id uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email) values(owner_id,owner_id||'@test.invalid'),(outsider,outsider||'@test.invalid');
  insert into public.organizations(id,name,created_by) values(empty_id,'Empty lifecycle test',owner_id),(used_id,'Used lifecycle test',owner_id);
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.manage_organization(empty_id,'delete','Empty lifecycle test');
    raise exception 'TEST FAILED: outsider deleted company';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    perform public.manage_organization(empty_id,'delete','Wrong name');
    raise exception 'TEST FAILED: missing name confirmation';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform public.manage_organization(empty_id,'delete','Empty lifecycle test');
  if exists(select 1 from public.organizations where id=empty_id) then raise exception 'TEST FAILED: empty company not deleted'; end if;
  insert into public.employees(id,name,phone,organization_id) values(gen_random_uuid(),'Test employee',used_id::text,used_id);
  begin
    perform public.manage_organization(used_id,'delete','Used lifecycle test');
    raise exception 'TEST FAILED: company with employee deleted';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform public.manage_organization(used_id,'archive','Used lifecycle test');
  if (select archived_at is null from public.organizations where id=used_id) then raise exception 'TEST FAILED: archive not saved'; end if;
  if not exists(select 1 from public.employees where organization_id=used_id) then raise exception 'TEST FAILED: archive removed employee'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    update public.organizations set archived_at=null where id=used_id;
    raise exception 'TEST FAILED: direct archive ownership bypass';
  exception when raise_exception then if sqlerrm like 'TEST FAILED:%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.manage_organization(used_id,'restore','Used lifecycle test');
  if (select archived_at is not null from public.organizations where id=used_id) then raise exception 'TEST FAILED: restore failed'; end if;
end $$;
