-- Tests RLS + contraintes du moteur pédagogique (PROMPT 4) — English Club
-- Exécution : après stubs + migrations (0001 → 0010).
-- Couvre : publication des leçons/exercices/médias (LESSONS, EXERCISES,
--          MEDIA), types de questions simples (D4), soumission unique
--          définitive + jamais d'auto-correction (D2, 0007), correction
--          réservée au professeur du cours (CORRECTIONS), professeur qui
--          ne change jamais les rôles, super_admin qui voit tout.
-- IDs dédiés (préfixes 9/aaaaaa1/aaaaaa2/bbbbbbb1/bbbbbbb2/cccccc1…) :
-- le fichier reste exécutable après les autres suites ou en base vierge.
-- NOT VERIFIED localement : psql/docker absents — exécution en CI au 1er push.

-- Helpers (redéfinis : exécution possible en session isolée) -----------------
create or replace function pg_temp.set_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
end $$;

-- Préparation : super_admin, 2 professeurs, 2 apprenants, contenus ----------
-- Mission 8 / D4 : rôle teacher via raw_app_meta_data (serveur) uniquement.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('99999999-9999-4999-8999-999999999999', 'ped-sa@test.co', '{"full_name":"SA"}', '{}'),
  ('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ped-teacher1@test.co', '{"full_name":"T1"}', '{"role":"teacher"}'),
  ('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ped-teacher2@test.co', '{"full_name":"T2"}', '{"role":"teacher"}'),
  ('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'ped-student1@test.co', '{"full_name":"S1"}', '{}'),
  ('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'ped-student2@test.co', '{"full_name":"S2"}', '{}');

-- super_admin : promotion hors inscription (comme roles-member-codes 6) ------
update public.profiles set role = 'super_admin', member_code = null
  where id = '99999999-9999-4999-8999-999999999999';

-- Cours : publié (T1) + brouillon (T1)
insert into public.courses (id, title, status, teacher_id) values
  ('ccccccc1-cccc-4ccc-8ccc-cccccccccccc', 'Ped cours publié', 'published',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('ccccccc2-cccc-4ccc-8ccc-cccccccccccc', 'Ped cours brouillon', 'draft',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

-- Leçons : publiée + brouillon (dans le cours publié) ; publiée dans le
-- cours brouillon (la publication doit être COMPLETE de bout en bout)
insert into public.lessons (id, course_id, title, position, status) values
  ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd', 'ccccccc1-cccc-4ccc-8ccc-cccccccccccc',
   'Ped leçon publiée', 1, 'published'),
  ('ddddddd2-dddd-4ddd-8ddd-dddddddddddd', 'ccccccc1-cccc-4ccc-8ccc-cccccccccccc',
   'Ped leçon brouillon', 2, 'draft'),
  ('ddddddd3-dddd-4ddd-8ddd-dddddddddddd', 'ccccccc2-cccc-4ccc-8ccc-cccccccccccc',
   'Ped leçon publiée (cours brouillon)', 1, 'published');

-- Exercices : publé (chaîne complète), brouillon, publié sous leçon
-- brouillon, publié sous cours brouillon
insert into public.exercises (id, lesson_id, title, position, statement,
                             question_type, status) values
  ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee', 'ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
   'Ped exo complet', 1, '{"question":"Q1?"}', 'text', 'published'),
  ('eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee', 'ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
   'Ped exo brouillon', 2, '{"question":"Q2?"}', 'text', 'draft'),
  ('eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee', 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
   'Ped exo sous leçon brouillon', 1, '{"question":"Q3?"}', 'text', 'published'),
  ('eeeeeee4-eeee-4eee-8eee-eeeeeeeeeeee', 'ddddddd3-dddd-4ddd-8ddd-dddddddddddd',
   'Ped exo sous cours brouillon', 1, '{"question":"Q4?"}', 'text', 'published');

-- Médias : rattachés à la leçon publiée, à la leçon brouillon, au cours
-- publié et au cours brouillon
insert into public.media_objects (id, lesson_id, course_id, bucket, storage_path,
                                  kind, uploaded_by) values
  ('ddddddd1-dddd-4ddd-8ddd-dddddddddd01', 'ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
   null, 'ec_media', 'ped/on-pub-lesson.pdf', 'document',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('ddddddd1-dddd-4ddd-8ddd-dddddddddd02', 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
   null, 'ec_media', 'ped/on-draft-lesson.pdf', 'document',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('ddddddd1-dddd-4ddd-8ddd-dddddddddd03', null, 'ccccccc1-cccc-4ccc-8ccc-cccccccccccc',
   'ec_media', 'ped/on-pub-course.pdf', 'document',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('ddddddd1-dddd-4ddd-8ddd-dddddddddd04', null, 'ccccccc2-cccc-4ccc-8ccc-cccccccccccc',
   'ec_media', 'ped/on-draft-course.pdf', 'document',
   'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

-- Fixtures F2 (mission 7.4, migration 0010) : le contenu publié n'est
-- accessible qu'aux apprenants INSCRITS au programme + niveau du cours.
-- Les DEUX cours sont rattachés afin que les refus des tests P5 isolent la
-- condition testée (brouillon de leçon/exercice/cours) et non l'absence de
-- rattachement ; S1 est inscrite (active), S2 ne l'est jamais.
insert into public.programs (id, name, position) values
  ('99999999-9999-4999-8999-999999999001', 'Ped programme F2', 1);

insert into public.levels (id, program_id, name, position) values
  ('99999999-9999-4999-8999-999999999002',
   '99999999-9999-4999-8999-999999999001', 'Ped niveau F2', 1);

update public.courses
   set program_id = '99999999-9999-4999-8999-999999999001',
       level_id   = '99999999-9999-4999-8999-999999999002'
 where id in ('ccccccc1-cccc-4ccc-8ccc-cccccccccccc',
              'ccccccc2-cccc-4ccc-8ccc-cccccccccccc');

insert into public.enrollments (student_id, program_id, level_id, status) values
  ('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   '99999999-9999-4999-8999-999999999001',
   '99999999-9999-4999-8999-999999999002',
   'active');

-- =============================================================================
-- P1. Défauts de publication + catalogue de valeurs (0007 / D4)
-- =============================================================================
do $$
declare v_status text; v_qtype text;
begin
  -- Défauts : tout se crée en brouillon (publication délibérée), type text
  insert into public.lessons (id, course_id, title, position)
    values ('ddddddd4-dddd-4ddd-8ddd-dddddddddddd',
            'ccccccc1-cccc-4ccc-8ccc-cccccccccccc', 'Ped leçon défaut', 3);
  select status into v_status from public.lessons
    where id = 'ddddddd4-dddd-4ddd-8ddd-dddddddddddd';
  if v_status <> 'draft' then
    raise exception 'ECHEC : leçon sans statut devrait être draft (=%)', v_status;
  end if;

  insert into public.exercises (id, lesson_id, title, position)
    values ('eeeeeee5-eeee-4eee-8eee-eeeeeeeeeeee',
            'ddddddd1-dddd-4ddd-8ddd-dddddddddddd', 'Ped exo défaut', 5);
  select status, question_type into v_status, v_qtype from public.exercises
    where id = 'eeeeeee5-eeee-4eee-8eee-eeeeeeeeeeee';
  if v_status <> 'draft' or v_qtype <> 'text' then
    raise exception 'ECHEC : exercice défaut attendu draft/text (=%/%)',
      v_status, v_qtype;
  end if;

  -- Statut hors catalogue refusé
  begin
    update public.lessons set status = 'archived'
      where id = 'ddddddd4-dddd-4ddd-8ddd-dddddddddddd';
    raise exception 'ECHEC : statut leçon invalide (archived) accepté';
  exception when check_violation then
    null; -- attendu
  end;

  -- Type de question hors des 4 types simples refusé (D4)
  begin
    update public.exercises set question_type = 'essay'
      where id = 'eeeeeee5-eeee-4eee-8eee-eeeeeeeeeeee';
    raise exception 'ECHEC : type de question invalide (essay) accepté';
  exception when check_violation then
    null; -- attendu
  end;

  -- Nettoyage des lignes de contrôle
  delete from public.exercises where id = 'eeeeeee5-eeee-4eee-8eee-eeeeeeeeeeee';
  delete from public.lessons where id = 'ddddddd4-dddd-4ddd-8ddd-dddddddddddd';
end $$;

-- =============================================================================
-- P2. Un apprenant ne voit que le contenu publié de bout en bout (D1)
-- =============================================================================
do $$
declare v_count int;
begin
  -- Leçons : seule la leçon du cours publié ET publiée est visible
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.lessons
    where id in ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd3-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd4-dddd-4ddd-8ddd-dddddddddddd');
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : student devrait voir 1 leçon publiée sur 3, en voit %',
      v_count;
  end if;

  -- Exercices : seule la chaîne complète (cours + leçon + exercice publiés)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.exercises
    where id in ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee4-eeee-4eee-8eee-eeeeeeeeeeee');
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : student devrait voir 1 exercice publié sur 4, en voit %',
      v_count;
  end if;

  -- F2 (mission 7.4) : un apprenant NON INSCRIT ne voit AUCUN contenu publié
  -- (leçons, exercices), même lorsque la publication est complète.
  perform pg_temp.set_user('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.lessons
    where id in ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd3-dddd-4ddd-8ddd-dddddddddddd');
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student2 non inscrit devrait voir 0 leçon publiée, en voit %',
      v_count;
  end if;

  perform pg_temp.set_user('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.exercises
    where id in ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee4-eeee-4eee-8eee-eeeeeeeeeeee');
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student2 non inscrit devrait voir 0 exercice publié, en voit %',
      v_count;
  end if;

  -- Le professeur 2 (non propriétaire) voit aussi la seule chaîne publiée
  perform pg_temp.set_user('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.exercises
    where id in ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee');
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : teacher2 devrait voir 1 exercice publié sur 2, en voit %',
      v_count;
  end if;
end $$;

-- =============================================================================
-- P3. Le propriétaire voit ses brouillons ; le super_admin voit tout
-- =============================================================================
do $$
declare v_count int;
begin
  perform pg_temp.set_user('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.lessons
    where id in ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd3-dddd-4ddd-8ddd-dddddddddddd');
  reset role;
  if v_count <> 3 then
    raise exception 'ECHEC : teacher1 devrait voir ses 3 leçons (dont brouillons), en voit %',
      v_count;
  end if;

  perform pg_temp.set_user('99999999-9999-4999-8999-999999999999');
  set role authenticated;
  select count(*) into v_count from public.lessons
    where id in ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd2-dddd-4ddd-8ddd-dddddddddddd',
                 'ddddddd3-dddd-4ddd-8ddd-dddddddddddd');
  if v_count <> 3 then
    reset role;
    raise exception 'ECHEC : super_admin devrait voir toutes les leçons, en voit %',
      v_count;
  end if;
  select count(*) into v_count from public.exercises
    where id in ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee',
                 'eeeeeee4-eeee-4eee-8eee-eeeeeeeeeeee');
  reset role;
  if v_count <> 4 then
    raise exception 'ECHEC : super_admin devrait voir tous les exercices, en voit %',
      v_count;
  end if;
end $$;

-- =============================================================================
-- P4. Ni l'apprenant ni un autre professeur ne créent de contenu
-- =============================================================================
do $$
begin
  -- apprenant : ni leçon ni exercice (deny-by-default)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.lessons (course_id, title, position)
      values ('ccccccc1-cccc-4ccc-8ccc-cccccccccccc', 'Tentative', 9);
    reset role;
    raise exception 'ECHEC : student a créé une leçon';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.exercises (lesson_id, title, position)
      values ('ddddddd1-dddd-4ddd-8ddd-dddddddddddd', 'Tentative', 9);
    reset role;
    raise exception 'ECHEC : student a créé un exercice';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;

  -- professeur 2 : pas de contenu dans le cours du professeur 1
  perform pg_temp.set_user('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  begin
    insert into public.lessons (course_id, title, position)
      values ('ccccccc1-cccc-4ccc-8ccc-cccccccccccc', 'Tentative T2', 9);
    reset role;
    raise exception 'ECHEC : teacher2 a créé une leçon dans le cours de teacher1';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;
end $$;

-- =============================================================================
-- P5. Soumission refusée tant que la publication n'est pas complète (0007)
-- =============================================================================
do $$
begin
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

  -- (a) exercice en brouillon
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer)
      values ('eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q":"x"}');
    reset role;
    raise exception 'ECHEC : soumission acceptée sur exercice brouillon';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;

  -- (b) leçon en brouillon
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer)
      values ('eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q":"x"}');
    reset role;
    raise exception 'ECHEC : soumission acceptée sous leçon brouillon';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;

  -- (c) cours en brouillon
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer)
      values ('eeeeeee4-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q":"x"}');
    reset role;
    raise exception 'ECHEC : soumission acceptée sous cours brouillon';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;

  -- (d) F2 (mission 7.4) : un apprenant NON INSCRIT ne peut pas répondre,
  -- même sur un exercice entièrement publié (gate inscription, 0010).
  perform pg_temp.set_user('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer)
      values ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q":"x"}');
    reset role;
    raise exception 'ECHEC : soumission acceptée pour un apprenant non inscrit';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu (F2)
  end;
end $$;

-- =============================================================================
-- P6. Jamais de correction auto-injectée par l'apprenant (0007)
--     (toutes les colonnes non nules : seule la RLS peut refuser ici)
-- =============================================================================
do $$
begin
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer,
                                    score, feedback, corrected_at, corrected_by)
      values ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q":"x"}',
              100, 'auto', now(),
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    reset role;
    raise exception 'ECHEC : student a injecté sa propre correction';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu (WITH CHECK 0007)
  end;
end $$;

-- =============================================================================
-- P7. Soumission unique et définitive (D2) : 1 soumission, figée
-- =============================================================================
do $$
declare v_answer text; v_n int;
begin
  -- (a) première soumission acceptée (chaîne complète publiée)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  insert into public.submissions (exercise_id, student_id, answer)
    values ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
            'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q1":"première"}');
  reset role;

  -- (b) second envoi refusé (contrainte unique)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.submissions (exercise_id, student_id, answer)
      values ('eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee',
              'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"q1":"seconde"}');
    reset role;
    raise exception 'ECHEC : double soumission acceptée (D2 violée)';
  exception when unique_violation then
    reset role; -- refus attendu
  end;

  -- (c) l'apprenant ne réécrit JAMAIS sa réponse (0 ligne, sans erreur)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.submissions set answer = '{"q1":"modifiée"}'
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then
    raise exception 'ECHEC : student a modifié sa soumission (lignes=%)', v_n;
  end if;
  select answer::text into v_answer from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  if v_answer is distinct from '{"q1": "première"}' then
    raise exception 'ECHEC : la réponse figée a changé (=%)', v_answer;
  end if;
end $$;

-- =============================================================================
-- P8. Le professeur ne corrige que SES travaux (CORRECTIONS) ; l'apprenant
--     voit la correction mais ne la modifie jamais
-- =============================================================================
do $$
declare v_n int; v_score numeric;
begin
  -- (a) le professeur du cours note et commente
  perform pg_temp.set_user('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  update public.submissions
    set score = 80, feedback = 'Bon travail',
        corrected_at = now(),
        corrected_by = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee'
      and student_id = 'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then
    raise exception 'ECHEC : teacher1 n a pas pu corriger (lignes=%)', v_n;
  end if;

  -- (b) un autre professeur ne touche à AUCUNE ligne
  perform pg_temp.set_user('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  update public.submissions set score = 10, feedback = 'Usurpé'
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then
    raise exception 'ECHEC : teacher2 a corrigé le travail d autrui (lignes=%)', v_n;
  end if;
  select score into v_score from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  if v_score <> 80 then
    raise exception 'ECHEC : la note a été altérée par teacher2 (=%)', v_score;
  end if;

  -- (c) l'apprenant LIT sa correction (feedback + note)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_n from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee'
      and score = 80 and feedback = 'Bon travail';
  reset role;
  if v_n <> 1 then
    raise exception 'ECHEC : student ne lit pas sa correction (lignes=%)', v_n;
  end if;

  -- (d) …mais ne la modifie JAMAIS (0 ligne)
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.submissions set score = 100, feedback = 'Triche'
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then
    raise exception 'ECHEC : student a modifié sa correction (lignes=%)', v_n;
  end if;
  select score into v_score from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  if v_score <> 80 then
    raise exception 'ECHEC : la note a changé après tentative élève (=%)', v_score;
  end if;
end $$;

-- =============================================================================
-- P9. Un professeur ne change jamais les rôles (règle métier)
-- =============================================================================
do $$
declare v_role text;
begin
  perform pg_temp.set_user('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  begin
    update public.profiles set role = 'super_admin'
      where id = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    reset role;
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu (profiles_update_own : role figé)
  end;

  select role into v_role from public.profiles
    where id = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if v_role <> 'teacher' then
    raise exception 'ECHEC : teacher1 a changé son rôle en %', v_role;
  end if;
end $$;

-- =============================================================================
-- P10. Médias : l'apprenant ne voit que le contenu publié (MEDIA / D1)
-- =============================================================================
do $$
declare v_count int;
begin
  perform pg_temp.set_user('bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.media_objects
    where storage_path in ('ped/on-pub-lesson.pdf',
                           'ped/on-draft-lesson.pdf',
                           'ped/on-pub-course.pdf',
                           'ped/on-draft-course.pdf');
  reset role;
  if v_count <> 2 then
    raise exception 'ECHEC : student devrait voir 2 médias publiés sur 4, en voit %',
      v_count;
  end if;

  -- F2 (mission 7.4) : un apprenant non inscrit ne voit AUCUN média publié.
  perform pg_temp.set_user('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.media_objects
    where storage_path in ('ped/on-pub-lesson.pdf',
                           'ped/on-draft-lesson.pdf',
                           'ped/on-pub-course.pdf',
                           'ped/on-draft-course.pdf');
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student2 non inscrit devrait voir 0 média publié, en voit %',
      v_count;
  end if;

  -- Le professeur propriétaire voit aussi ses médias de brouillon
  perform pg_temp.set_user('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.media_objects
    where storage_path = 'ped/on-draft-lesson.pdf';
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : teacher1 ne voit pas son média brouillon (lignes=%)',
      v_count;
  end if;

  -- Un autre professeur ne voit pas le brouillon du cours d autrui
  perform pg_temp.set_user('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.media_objects
    where storage_path in ('ped/on-draft-lesson.pdf', 'ped/on-draft-course.pdf');
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : teacher2 voit les médias brouillons de teacher1 (lignes=%)',
      v_count;
  end if;
end $$;

-- =============================================================================
-- P11. Isolation des soumissions + super_admin voit tout (SA contrôle tout)
-- =============================================================================
do $$
declare v_count int;
begin
  -- Un apprenant ne voit que SES soumissions
  perform pg_temp.set_user('bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student2 voit la soumission d un camarade (lignes=%)',
      v_count;
  end if;

  -- Le super_admin voit la soumission (tous les travaux)
  perform pg_temp.set_user('99999999-9999-4999-8999-999999999999');
  set role authenticated;
  select count(*) into v_count from public.submissions
    where exercise_id = 'eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee';
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : super_admin ne voit pas la soumission (lignes=%)',
      v_count;
  end if;
end $$;

-- =============================================================================
-- Fin : toutes les assertions sont passées (sinon une exception ECHEC
-- interrompt le script avec code non nul).
-- =============================================================================
select 'TOUS LES TESTS MOTEUR PEDAGOGIQUE PASSENT' as resultat;
