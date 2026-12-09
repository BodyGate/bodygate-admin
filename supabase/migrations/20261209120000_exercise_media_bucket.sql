-- Bucket pubblico per i video degli esercizi (importati da Atlas).
-- Sono dimostrazioni di esercizi, non dati personali: lettura pubblica via URL, scrittura solo con service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-media', 'exercise-media', true, 20971520, array['video/mp4'])
on conflict (id) do nothing;
