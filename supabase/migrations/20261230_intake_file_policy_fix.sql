-- Fix literal dot escaping in the existing invitation-only storage policies.
begin;
alter policy intake_files_insert on storage.objects with check (
 bucket_id='astor-intake-pilot' and array_length(storage.foldername(name),1)=2
 and name ~ '/((left|right)(Dorsal|Plantar|Medial|Lateral|Posterior)[.](jpg|jpeg|png|webp)|(postureFront|postureBack|postureRight|postureLeft)[.](jpg|jpeg|png|webp)|(prescription|studyReport)[.](jpg|jpeg|png|webp|pdf)|gaitVideo[.](mp4|webm|mov))$'
 and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
);
alter policy intake_files_update on storage.objects with check (
 bucket_id='astor-intake-pilot' and array_length(storage.foldername(name),1)=2
 and name ~ '/((left|right)(Dorsal|Plantar|Medial|Lateral|Posterior)[.](jpg|jpeg|png|webp)|(postureFront|postureBack|postureRight|postureLeft)[.](jpg|jpeg|png|webp)|(prescription|studyReport)[.](jpg|jpeg|png|webp|pdf)|gaitVideo[.](mp4|webm|mov))$'
 and exists(select 1 from public.astor_intake_cases c where c.owner_id=(select auth.uid()) and c.status in ('draft','needs_correction')
 and (storage.foldername(name))[1]=c.owner_id::text and (storage.foldername(name))[2]=c.id::text)
);
commit;
