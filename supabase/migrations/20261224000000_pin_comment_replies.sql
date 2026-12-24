-- Mantener las respuestas al borrar el comentario al que contestaban.
begin;
alter table public.pin_comments
  add column parent_comment_id uuid,
  add constraint pin_comments_pin_id_id_key unique (pin_id, id),
  add constraint pin_comments_no_self_reply check (parent_comment_id <> id),
  add constraint pin_comments_parent_fk foreign key (pin_id, parent_comment_id)
    references public.pin_comments (pin_id, id) on delete set null (parent_comment_id);
create index if not exists pin_comments_parent_idx on public.pin_comments (pin_id, parent_comment_id);
commit;
