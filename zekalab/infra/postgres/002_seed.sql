-- ZekaLab Seed Data (Bilingual TR/EN Cognitive Puzzles, Demo Personas & Elo Baseline)

-- Demo Users (1-Click Recruiter / Reviewer Personas)
INSERT INTO users (id, firebase_uid, display_name, email, role, current_elo, rating_deviation, streak_best)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'demo-player-uid', 'Defne Yılmaz', 'player@zekalab.dev', 'player', 1320, 145.00, 6),
  ('11111111-1111-4111-8111-111111111102', 'demo-editor-uid', 'Kerem Aydın', 'editor@zekalab.dev', 'editor', 1410, 120.00, 8),
  ('11111111-1111-4111-8111-111111111103', 'demo-admin-uid', 'Abdullah Özder', 'admin@zekalab.dev', 'admin', 1540, 95.00, 11),
  ('11111111-1111-4111-8111-111111111104', 'seed-user-04', 'Zeynep Kaya', 'zeynep@zekalab.dev', 'player', 1485, 110.00, 9),
  ('11111111-1111-4111-8111-111111111105', 'seed-user-05', 'Mert Demir', 'mert@zekalab.dev', 'player', 1275, 160.00, 5),
  ('11111111-1111-4111-8111-111111111106', 'seed-user-06', 'Elif Şahin', 'elif@zekalab.dev', 'player', 1390, 130.00, 7)
ON CONFLICT (firebase_uid) DO NOTHING;

-- Baseline Elo History (multi-day trajectory so PERCENT_RANK / DENSE_RANK & Elo curve render cleanly)
INSERT INTO elo_history (user_id, category, elo_before, elo_after, delta, recorded_at)
SELECT * FROM (VALUES
  ('11111111-1111-4111-8111-111111111101'::uuid, 'numeric', 1200, 1228,  +28, NOW() - INTERVAL '10 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'spatial', 1228, 1255,  +27, NOW() - INTERVAL '8 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'logic',   1255, 1295,  +40, NOW() - INTERVAL '6 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'verbal',  1295, 1282,  -13, NOW() - INTERVAL '4 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'numeric', 1282, 1290,   +8, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'spatial', 1290, 1285,   -5, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'logic',   1285, 1345,  +60, NOW() - INTERVAL '1 day'),
  ('11111111-1111-4111-8111-111111111101'::uuid, 'verbal',  1345, 1360,  +15, NOW() - INTERVAL '6 hours'),
  ('11111111-1111-4111-8111-111111111102'::uuid, 'logic',   1320, 1418,  +98, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111102'::uuid, 'numeric', 1310, 1395,  +85, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111102'::uuid, 'verbal',  1340, 1425,  +85, NOW() - INTERVAL '1 day'),
  ('11111111-1111-4111-8111-111111111102'::uuid, 'spatial', 1330, 1400,  +70, NOW() - INTERVAL '12 hours'),
  ('11111111-1111-4111-8111-111111111103'::uuid, 'logic',   1400, 1560, +160, NOW() - INTERVAL '4 days'),
  ('11111111-1111-4111-8111-111111111103'::uuid, 'numeric', 1400, 1530, +130, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111103'::uuid, 'verbal',  1400, 1510, +110, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111103'::uuid, 'spatial', 1400, 1555, +155, NOW() - INTERVAL '1 day'),
  ('11111111-1111-4111-8111-111111111104'::uuid, 'logic',   1350, 1490, +140, NOW() - INTERVAL '4 days'),
  ('11111111-1111-4111-8111-111111111104'::uuid, 'numeric', 1350, 1480, +130, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111104'::uuid, 'verbal',  1350, 1470, +120, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111104'::uuid, 'spatial', 1350, 1500, +150, NOW() - INTERVAL '1 day'),
  ('11111111-1111-4111-8111-111111111105'::uuid, 'logic',   1200, 1260,  +60, NOW() - INTERVAL '4 days'),
  ('11111111-1111-4111-8111-111111111105'::uuid, 'numeric', 1200, 1295,  +95, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111105'::uuid, 'verbal',  1200, 1250,  +50, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111105'::uuid, 'spatial', 1200, 1280,  +80, NOW() - INTERVAL '1 day'),
  ('11111111-1111-4111-8111-111111111106'::uuid, 'logic',   1300, 1410, +110, NOW() - INTERVAL '4 days'),
  ('11111111-1111-4111-8111-111111111106'::uuid, 'numeric', 1300, 1380,  +80, NOW() - INTERVAL '3 days'),
  ('11111111-1111-4111-8111-111111111106'::uuid, 'verbal',  1300, 1405, +105, NOW() - INTERVAL '2 days'),
  ('11111111-1111-4111-8111-111111111106'::uuid, 'spatial', 1300, 1365,  +65, NOW() - INTERVAL '1 day')
) AS v(user_id, category, elo_before, elo_after, delta, recorded_at)
WHERE NOT EXISTS (SELECT 1 FROM elo_history LIMIT 1);

-- 12 Curated Bilingual Cognitive Questions (3 per category: logic, numeric, verbal, spatial)
INSERT INTO questions (id, category, difficulty_rating, status, source, cognitive_tags, created_by)
VALUES
  ('22222222-2222-4222-8222-222222222201', 'logic',   1150, 'published', 'curated', '["deduction","syllogism"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222202', 'logic',   1320, 'published', 'curated', '["truth-tellers","constraints"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222203', 'logic',   1480, 'published', 'langgraph_ai', '["ordering","elimination"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222204', 'numeric', 1120, 'published', 'curated', '["sequence","differences"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222205', 'numeric', 1290, 'published', 'curated', '["alternating-series","pattern"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222206', 'numeric', 1460, 'published', 'langgraph_ai', '["modular-arithmetic","logic"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222207', 'verbal',  1160, 'published', 'curated', '["analogy","semantics"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222208', 'verbal',  1310, 'published', 'curated', '["inference","precision"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222209', 'verbal',  1440, 'published', 'langgraph_ai', '["classification","abstraction"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222210', 'spatial', 1180, 'published', 'procedural_raven', '["raven-matrix","rotation"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222211', 'spatial', 1340, 'published', 'procedural_raven', '["raven-matrix","progression"]'::jsonb, '11111111-1111-4111-8111-111111111103'),
  ('22222222-2222-4222-8222-222222222212', 'spatial', 1490, 'published', 'curated', '["cube-folding","mental-rotation"]'::jsonb, '11111111-1111-4111-8111-111111111103')
ON CONFLICT (id) DO NOTHING;

INSERT INTO question_versions (id, question_id, version_num, prompt_tr, prompt_en, options_tr, options_en, correct_option_index, explanation_tr, explanation_en, visual_spec)
VALUES
  (
    '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 1,
    'Tüm algoritmalar sonlu adımlıdır. Bazı bulmacalar algoritmalarla çözülebilir. Bu iki öncülden kesin olarak hangisi çıkar?',
    'All algorithms terminate in finite steps. Some puzzles can be solved by algorithms. Which statement follows with certainty?',
    '["Tüm bulmacalar sonlu adımlıdır","Bazı bulmacalar sonlu adımlı yöntemlerle çözülebilir","Hiçbir algoritma bulmaca çözemez","Sonlu adımlı her yöntem algoritmadır"]'::jsonb,
    '["All puzzles terminate in finite steps","Some puzzles can be solved by finite-step methods","No algorithm can solve puzzles","Every finite-step method is an algorithm"]'::jsonb,
    1,
    'Bazı bulmacalar algoritmalarla çözülebildiğine ve her algoritma sonlu adımlı olduğuna göre, bazı bulmacalar sonlu adımlı yöntemlerle çözülebilir.',
    'Since some puzzles are solvable by algorithms and every algorithm is finite-step, some puzzles are solvable via finite-step methods.',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202', 1,
    'Üç kutudan yalnızca birinde ödül var. Kutu A: "Ödül bende değil." Kutu B: "Ödül C''de." Kutu C: "Ödül B''de değil." Yalnızca BİR ifade doğruysa ödül hangi kutudadır?',
    'Exactly one of three boxes holds a prize. Box A: "Not in A." Box B: "It is in C." Box C: "Not in B." If ONLY ONE statement is true, where is the prize?',
    '["Kutu A","Kutu B","Kutu C","Belirlenemez"]'::jsonb,
    '["Box A","Box B","Box C","Cannot be determined"]'::jsonb,
    0,
    'Ödül A''daysa: A yanlış, B yanlış, C ("B''de değil") DOĞRU olur — tam olarak 1 doğru ifade sağlanır.',
    'If the prize is in A: A is false, B is false, and C ("Not in B") is TRUE — satisfying exactly one true statement.',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203', 1,
    'Dört yarışmacı (E, F, G, H) 1''den 4''e sıralanmıştır. H, E''nin hemen arkasındadır. F, H''nin hemen arkasındadır. G birinci sırada bitirdiğine göre 4. kimdir?',
    'Four finalists (E, F, G, H) finish 1st to 4th. H finishes immediately behind E, and F finishes immediately behind H. If G finishes 1st, who finishes 4th?',
    '["E","G","H","F"]'::jsonb,
    '["E","G","H","F"]'::jsonb,
    3,
    'E-H-F üçlüsü ardışık blok oluşturur. G 1. sıradaysa sıralama kesinlikle G(1), E(2), H(3), F(4) olur; 4. yarışmacı F''dir.',
    'E-H-F forms a consecutive block. With G in 1st place, the unique order is G(1), E(2), H(3), F(4), so F finishes 4th.',
    '{"type":"ordering_slots","tokens":["E","F","G","H"],"initialOrder":["F","H","E","G"],"constraints":[{"kind":"fixed","token":"G","position":1,"labelTr":"G 1. sırada bitirir","labelEn":"G finishes 1st"},{"kind":"immediately_after","token":"H","target":"E","labelTr":"H, E''nin hemen arkasında","labelEn":"H is right behind E"},{"kind":"immediately_after","token":"F","target":"H","labelTr":"F, H''nin hemen arkasında","labelEn":"F is right behind H"}]}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222204', 1,
    'Sayı dizisindeki soru işareti yerine hangisi gelmelidir?  3, 7, 15, 31, 63, ?',
    'Which number replaces the question mark?  3, 7, 15, 31, 63, ?',
    '["95","125","127","129"]'::jsonb,
    '["95","125","127","129"]'::jsonb,
    2,
    'Her terim bir öncekinin 2 katının 1 fazlasıdır (2n + 1): 63 × 2 + 1 = 127.',
    'Each term follows 2n + 1 (or 2^k - 1): 63 × 2 + 1 = 127.',
    '{"type":"function_machine","ruleKind":"pow2_minus_1","seedInputs":[1,2,3,4,5],"targetInput":6,"hypotheses":[{"id":"h1","formula":"2n + 1","labelTr":"Doğrusal artış","labelEn":"Linear growth","isCorrect":false},{"id":"h2","formula":"2^(n+1) - 1","labelTr":"Üstel ikiye katlanan fark","labelEn":"Exponential doubling diff","isCorrect":true},{"id":"h3","formula":"n² + 2","labelTr":"Karesel dizi","labelEn":"Quadratic growth","isCorrect":false}]}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222205', 1,
    'İki iç içe örüntüden oluşan dizide sonraki sayı nedir?  2, 10, 4, 15, 8, 20, 16, ?',
    'Find the next term in this interleaved sequence:  2, 10, 4, 15, 8, 20, 16, ?',
    '["24","25","30","32"]'::jsonb,
    '["24","25","30","32"]'::jsonb,
    1,
    'Tek sıralar 2 ile çarpılır (2, 4, 8, 16); çift sıralar 5 artar (10, 15, 20, 25).',
    'Odd positions double (2, 4, 8, 16); even positions increase by +5 (10, 15, 20, 25).',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222206', 1,
    'Bir dijital saat şu an 14:00''ü gösteriyor. Tam 100 saat sonra saat kaçı gösterir?',
    'A 24-hour digital clock currently reads 14:00. What time will it display exactly 100 hours later?',
    '["16:00","18:00","20:00","22:00"]'::jsonb,
    '["16:00","18:00","20:00","22:00"]'::jsonb,
    1,
    '100 ≡ 4 (mod 24). 14:00 + 4 saat = 18:00.',
    '100 mod 24 = 4. Adding 4 hours to 14:00 gives 18:00.',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222207', 1,
    'PUSULA : YÖN ilişkisine en yakın analoji hangisidir?',
    'Which pair shares the closest relationship to COMPASS : DIRECTION?',
    '["TERMOMETRE : SICAKLIK","HARİTA : DAĞ","SAAT : TAKVİM","TELESKOP : BULUT"]'::jsonb,
    '["THERMOMETER : TEMPERATURE","MAP : MOUNTAIN","CLOCK : CALENDAR","TELESCOPE : CLOUD"]'::jsonb,
    0,
    'Pusula yönü belirleyen ölçüm aracıdır; termometre sıcaklığı ölçen araçtır.',
    'A compass is an instrument that determines direction, just as a thermometer measures temperature.',
    '{"type":"analogy_bridge","relationTr":"Ölçüm Aracı → Fiziksel Büyüklük","relationEn":"Instrument → Measured Quantity","pairs":[{"id":"p1","leftTr":"Pusula","leftEn":"Compass","rightTr":"Yön","rightEn":"Direction"},{"id":"p2","leftTr":"Termometre","leftEn":"Thermometer","rightTr":"Sıcaklık","rightEn":"Temperature"},{"id":"p3","leftTr":"Kronometre","leftEn":"Stopwatch","rightTr":"Süre","rightEn":"Duration"},{"id":"p4","leftTr":"Barometre","leftEn":"Barometer","rightTr":"Basınç","rightEn":"Pressure"}]}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222208', 1,
    '"Hızlı kararlar her zaman isabetli değildir; ancak veri destekli hız, rekabet avantajı yaratır." cümlesinden hangisi desteklenir?',
    '"Fast decisions are not always accurate; however, data-backed speed creates a competitive edge." Which conclusion is supported?',
    '["Yavaş kararlar her zaman doğrudur","Hız tek başına doğruluk garantisi vermez","Veri kullanmak karar süresini uzatır","Rekabet avantajı yalnızca sezgiden gelir"]'::jsonb,
    '["Slow decisions are always right","Speed alone does not guarantee accuracy","Using data slows down decisions","Competitive edge comes solely from intuition"]'::jsonb,
    1,
    'İlk yargı, hızın tek başına isabet garantisi vermediğini doğrudan ifade eder.',
    'The first clause explicitly states that speed by itself does not guarantee accuracy.',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333309', '22222222-2222-4222-8222-222222222209', 1,
    'Aşağıdaki kavramlardan hangisi diğer üçünün ortak kümesi dışında kalır?',
    'Which concept does NOT belong to the common category shared by the other three?',
    '["Tümevarım","Tümdengelim","Analoji","Korelasyon"]'::jsonb,
    '["Induction","Deduction","Analogy","Correlation"]'::jsonb,
    3,
    'Tümevarım, tümdengelim ve analoji akıl yürütme (mantıksal çıkarım) yöntemleridir; korelasyon ise istatistiksel ilişki ölçüsüdür.',
    'Induction, deduction, and analogy are forms of logical reasoning, whereas correlation is a statistical measure of association.',
    NULL
  ),
  (
    '33333333-3333-4333-8333-333333333310', '22222222-2222-4222-8222-222222222210', 1,
    '3×3 Raven Matrisi: Her satırda ok saat yönünde 90° döner ve nokta sayısı 1 artar. Sağ alt karede ne olmalıdır?',
    '3×3 Raven Matrix: In each row, the arrow rotates 90° clockwise and dot count increases by +1. What belongs in the bottom-right cell?',
    '["Aşağı ok + 3 nokta","Sol ok + 3 nokta","Yukarı ok + 2 nokta","Sağ ok + 3 nokta"]'::jsonb,
    '["Down arrow + 3 dots","Left arrow + 3 dots","Up arrow + 2 dots","Right arrow + 3 dots"]'::jsonb,
    1,
    'Son satırda ok Yukarı → Sağ → Aşağı ya da Sağ → Aşağı → Sol ilerler; 3. sütunda 3 nokta ve Sol ok kuralı tamamlar.',
    'Following +90° clockwise rotation across the third row (Right → Down → Left) with +1 dot per step yields Left arrow + 3 dots.',
    '{"type":"raven_3x3","rule":"rotate_90_cw_and_inc_dots","rows":[[{"shape":"arrow","rot":0,"dots":1},{"shape":"arrow","rot":90,"dots":2},{"shape":"arrow","rot":180,"dots":3}],[{"shape":"arrow","rot":90,"dots":1},{"shape":"arrow","rot":180,"dots":2},{"shape":"arrow","rot":270,"dots":3}],[{"shape":"arrow","rot":90,"dots":1},{"shape":"arrow","rot":180,"dots":2},null]]}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333311', '22222222-2222-4222-8222-222222222211', 1,
    '3×3 Raven Matrisi: Her satırda Daire, Kare ve Üçgen tam bir kez görünür (dağılım-3 kuralı) ve renk sırası Mavi → Yeşil → Turuncu ilerler. Eksik hücre hangisidir?',
    '3×3 Raven Matrix: Each row contains Circle, Square, and Triangle exactly once (distribution-of-3) with colors Blue → Green → Orange. Which cell completes the matrix?',
    '["Turuncu Üçgen","Yeşil Kare","Turuncu Daire","Mavi Üçgen"]'::jsonb,
    '["Orange Triangle","Green Square","Orange Circle","Blue Triangle"]'::jsonb,
    0,
    '3. satırda Daire (Mavi) ve Kare (Yeşil) bulunduğundan, 3. sütunu Turuncu Üçgen tamamlar.',
    'Row 3 already has Blue Circle and Green Square, so Orange Triangle completes both the shape distribution and color progression.',
    '{"type":"raven_3x3","rule":"distribution_of_3","rows":[[{"shape":"circle","color":"#2563EB"},{"shape":"square","color":"#0D9488"},{"shape":"triangle","color":"#D97706"}],[{"shape":"square","color":"#2563EB"},{"shape":"triangle","color":"#0D9488"},{"shape":"circle","color":"#D97706"}],[{"shape":"circle","color":"#2563EB"},{"shape":"square","color":"#0D9488"},null]]}'::jsonb
  ),
  (
    '33333333-3333-4333-8333-333333333312', '22222222-2222-4222-8222-222222222212', 1,
    'Açık haldeki bir küpün karşılıklı yüz çiftleri (1-6), (2-5), (3-4) şeklindedir. Üst yüzde 2, ön yüzde 3 görünüyorsa küpün alt yüzünde hangi sayı vardır?',
    'A standard cube has opposite face pairs (1-6), (2-5), and (3-4). If 2 is on top and 3 is in front, which number is on the bottom face?',
    '["4","5","6","1"]'::jsonb,
    '["4","5","6","1"]'::jsonb,
    1,
    'Üst yüzün karşısı alt yüzdür; 2 ile 5 karşılıklı olduğundan alt yüzde 5 bulunur.',
    'The bottom face is directly opposite the top face; since 2 and 5 are opposite pairs, 5 is on the bottom.',
    NULL
  )
ON CONFLICT (id) DO NOTHING;

-- Link active_version_id on questions
UPDATE questions q
SET active_version_id = qv.id
FROM question_versions qv
WHERE qv.question_id = q.id AND qv.version_num = 1 AND q.active_version_id IS NULL;

-- Sample LangGraph Agent Generation Log (so Editor Studio shows a real Verifier Trace on first load)
INSERT INTO agent_generation_logs (id, question_id, workflow_run_id, category, target_difficulty, model_name, retry_count, is_valid, quality_score, latency_ms, verifier_reasoning, trace_steps, status)
VALUES (
  '44444444-4444-4444-8444-444444444401',
  '22222222-2222-4222-8222-222222222206',
  'run-seed-001',
  'numeric',
  1450,
  'gemini-2.5-flash',
  1,
  TRUE,
  92,
  1840,
  'Blind Verifier independently solved 100 mod 24 = 4 -> 14:00 + 4h = 18:00 (option index 1). Zero distractor ambiguity confirmed.',
  '[
    {"node":"generatorNode","status":"passed","latencyMs":620,"summary":"Drafted modular-arithmetic clock puzzle (attempt 1)","attempt":1},
    {"node":"verifierNode","status":"retry","latencyMs":490,"summary":"Flagged phrasing ambiguity on 12h vs 24h clock; requested revision","attempt":1},
    {"node":"generatorNode","status":"passed","latencyMs":410,"summary":"Revised stem to explicitly specify 24-hour digital clock","attempt":2},
    {"node":"verifierNode","status":"passed","latencyMs":320,"summary":"Blind solver matched canonical index 1 with 98% confidence","attempt":2},
    {"node":"calibratorNode","status":"passed","latencyMs":180,"summary":"Assigned Elo 1460 and Quality Score 92/100","attempt":2}
  ]'::jsonb,
  'published'
)
ON CONFLICT (id) DO NOTHING;

-- Realistic Seeded Completed Sessions & Answers (populates Leaderboard Podium & Analytics Speed on first load)
INSERT INTO sessions (id, user_id, mode, category_filter, question_version_ids, started_at, expires_at, finished_at, status, total_score, max_streak)
SELECT * FROM (VALUES
  ('55555555-5555-4555-8555-555555555101'::uuid, '11111111-1111-4111-8111-111111111103'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333304","33333333-3333-4333-8333-333333333307","33333333-3333-4333-8333-333333333310"]'::jsonb, NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days' + INTERVAL '5 min', NOW() - INTERVAL '4 days' + INTERVAL '2 min', 'finished', 540, 4),
  ('55555555-5555-4555-8555-555555555102'::uuid, '11111111-1111-4111-8111-111111111103'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333302","33333333-3333-4333-8333-333333333305","33333333-3333-4333-8333-333333333308","33333333-3333-4333-8333-333333333311"]'::jsonb, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '5 min', NOW() - INTERVAL '2 days' + INTERVAL '2 min', 'finished', 520, 3),
  ('55555555-5555-4555-8555-555555555103'::uuid, '11111111-1111-4111-8111-111111111103'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333303","33333333-3333-4333-8333-333333333306","33333333-3333-4333-8333-333333333309","33333333-3333-4333-8333-333333333312"]'::jsonb, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '5 min', NOW() - INTERVAL '1 day' + INTERVAL '2 min', 'finished', 610, 4),
  ('55555555-5555-4555-8555-555555555201'::uuid, '11111111-1111-4111-8111-111111111104'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333304","33333333-3333-4333-8333-333333333307","33333333-3333-4333-8333-333333333310"]'::jsonb, NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days' + INTERVAL '5 min', NOW() - INTERVAL '3 days' + INTERVAL '2 min', 'finished', 490, 3),
  ('55555555-5555-4555-8555-555555555202'::uuid, '11111111-1111-4111-8111-111111111104'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333302","33333333-3333-4333-8333-333333333305","33333333-3333-4333-8333-333333333308","33333333-3333-4333-8333-333333333311"]'::jsonb, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '5 min', NOW() - INTERVAL '1 day' + INTERVAL '2 min', 'finished', 530, 4),
  ('55555555-5555-4555-8555-555555555301'::uuid, '11111111-1111-4111-8111-111111111102'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333305","33333333-3333-4333-8333-333333333308","33333333-3333-4333-8333-333333333312"]'::jsonb, NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days' + INTERVAL '5 min', NOW() - INTERVAL '3 days' + INTERVAL '2 min', 'finished', 420, 3),
  ('55555555-5555-4555-8555-555555555302'::uuid, '11111111-1111-4111-8111-111111111102'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333303","33333333-3333-4333-8333-333333333306","33333333-3333-4333-8333-333333333309","33333333-3333-4333-8333-333333333310"]'::jsonb, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '5 min', NOW() - INTERVAL '1 day' + INTERVAL '2 min', 'finished', 460, 3),
  ('55555555-5555-4555-8555-555555555401'::uuid, '11111111-1111-4111-8111-111111111106'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333304","33333333-3333-4333-8333-333333333308","33333333-3333-4333-8333-333333333311"]'::jsonb, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '5 min', NOW() - INTERVAL '2 days' + INTERVAL '2 min', 'finished', 390, 2),
  ('55555555-5555-4555-8555-555555555501'::uuid, '11111111-1111-4111-8111-111111111101'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333304","33333333-3333-4333-8333-333333333307","33333333-3333-4333-8333-333333333310"]'::jsonb, NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days' + INTERVAL '5 min', NOW() - INTERVAL '3 days' + INTERVAL '2 min', 'finished', 360, 2),
  ('55555555-5555-4555-8555-555555555502'::uuid, '11111111-1111-4111-8111-111111111101'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333302","33333333-3333-4333-8333-333333333305","33333333-3333-4333-8333-333333333308","33333333-3333-4333-8333-333333333311"]'::jsonb, NOW() - INTERVAL '1 day', NOW() - INTERVAL '1 day' + INTERVAL '5 min', NOW() - INTERVAL '1 day' + INTERVAL '2 min', 'finished', 410, 3),
  ('55555555-5555-4555-8555-555555555601'::uuid, '11111111-1111-4111-8111-111111111105'::uuid, 'adaptive', NULL, '["33333333-3333-4333-8333-333333333301","33333333-3333-4333-8333-333333333304","33333333-3333-4333-8333-333333333307","33333333-3333-4333-8333-333333333312"]'::jsonb, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days' + INTERVAL '5 min', NOW() - INTERVAL '2 days' + INTERVAL '2 min', 'finished', 310, 2)
) AS v(id, user_id, mode, category_filter, question_version_ids, started_at, expires_at, finished_at, status, total_score, max_streak)
WHERE NOT EXISTS (SELECT 1 FROM sessions LIMIT 1);

INSERT INTO session_answers (session_id, question_version_id, submitted_option_index, is_correct, response_ms, hints_used, awarded_points, flagged_anomaly, answered_at)
SELECT * FROM (VALUES
  -- Abdullah Özder (Admin, 11/12 = 92%)
  ('55555555-5555-4555-8555-555555555101'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  4800, 0, 130, FALSE, NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555555101'::uuid, '33333333-3333-4333-8333-333333333304'::uuid, 2, TRUE,  5200, 0, 140, FALSE, NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555555101'::uuid, '33333333-3333-4333-8333-333333333307'::uuid, 0, TRUE,  4100, 0, 135, FALSE, NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555555101'::uuid, '33333333-3333-4333-8333-333333333310'::uuid, 1, TRUE,  6900, 0, 135, FALSE, NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555555102'::uuid, '33333333-3333-4333-8333-333333333302'::uuid, 0, TRUE,  5500, 0, 160, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555102'::uuid, '33333333-3333-4333-8333-333333333305'::uuid, 1, TRUE,  6200, 0, 170, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555102'::uuid, '33333333-3333-4333-8333-333333333308'::uuid, 0, FALSE, 7100, 0,   0, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555102'::uuid, '33333333-3333-4333-8333-333333333311'::uuid, 0, TRUE,  5800, 0, 190, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555103'::uuid, '33333333-3333-4333-8333-333333333303'::uuid, 3, TRUE,  6400, 0, 150, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555103'::uuid, '33333333-3333-4333-8333-333333333306'::uuid, 1, TRUE,  5900, 0, 150, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555103'::uuid, '33333333-3333-4333-8333-333333333309'::uuid, 3, TRUE,  4900, 0, 155, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555103'::uuid, '33333333-3333-4333-8333-333333333312'::uuid, 1, TRUE,  6600, 0, 155, FALSE, NOW() - INTERVAL '1 day'),
  -- Zeynep Kaya (7/8 = 88%)
  ('55555555-5555-4555-8555-555555555201'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  5100, 0, 125, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555201'::uuid, '33333333-3333-4333-8333-333333333304'::uuid, 2, TRUE,  5900, 0, 125, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555201'::uuid, '33333333-3333-4333-8333-333333333307'::uuid, 0, TRUE,  4700, 0, 120, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555201'::uuid, '33333333-3333-4333-8333-333333333310'::uuid, 0, FALSE, 8400, 1,   0, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555202'::uuid, '33333333-3333-4333-8333-333333333302'::uuid, 0, TRUE,  6100, 0, 130, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555202'::uuid, '33333333-3333-4333-8333-333333333305'::uuid, 1, TRUE,  5400, 0, 135, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555202'::uuid, '33333333-3333-4333-8333-333333333308'::uuid, 1, TRUE,  5200, 0, 130, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555202'::uuid, '33333333-3333-4333-8333-333333333311'::uuid, 0, TRUE,  6800, 0, 135, FALSE, NOW() - INTERVAL '1 day'),
  -- Kerem Aydın (6/8 = 75%)
  ('55555555-5555-4555-8555-555555555301'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  5800, 0, 140, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555301'::uuid, '33333333-3333-4333-8333-333333333305'::uuid, 1, TRUE,  7200, 0, 140, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555301'::uuid, '33333333-3333-4333-8333-333333333308'::uuid, 1, TRUE,  5300, 0, 140, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555301'::uuid, '33333333-3333-4333-8333-333333333312'::uuid, 0, FALSE, 9100, 1,   0, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555302'::uuid, '33333333-3333-4333-8333-333333333303'::uuid, 3, TRUE,  7400, 0, 150, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555302'::uuid, '33333333-3333-4333-8333-333333333306'::uuid, 1, TRUE,  6100, 0, 155, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555302'::uuid, '33333333-3333-4333-8333-333333333309'::uuid, 3, TRUE,  5600, 0, 155, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555302'::uuid, '33333333-3333-4333-8333-333333333310'::uuid, 3, FALSE, 8900, 1,   0, FALSE, NOW() - INTERVAL '1 day'),
  -- Elif Şahin (3/4 = 75%)
  ('55555555-5555-4555-8555-555555555401'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  6200, 0, 130, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555401'::uuid, '33333333-3333-4333-8333-333333333304'::uuid, 2, TRUE,  5900, 0, 130, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555401'::uuid, '33333333-3333-4333-8333-333333333308'::uuid, 2, FALSE, 8200, 1,   0, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555401'::uuid, '33333333-3333-4333-8333-333333333311'::uuid, 0, TRUE,  7100, 0, 130, FALSE, NOW() - INTERVAL '2 days'),
  -- Defne Yılmaz (Demo Player, 6/8 = 75%, multi-day streak ending today with 3 answers -> live Daily Quests + 28-day heatmap!)
  ('55555555-5555-4555-8555-555555555501'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  5400, 0, 120, FALSE, NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555555501'::uuid, '33333333-3333-4333-8333-333333333304'::uuid, 2, TRUE,  6100, 0, 120, FALSE, NOW() - INTERVAL '3 days'),
  ('55555555-5555-4555-8555-555555555501'::uuid, '33333333-3333-4333-8333-333333333307'::uuid, 0, TRUE,  4800, 0, 120, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555501'::uuid, '33333333-3333-4333-8333-333333333310'::uuid, 2, FALSE, 9200, 1,   0, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555502'::uuid, '33333333-3333-4333-8333-333333333302'::uuid, 0, TRUE,  6300, 0, 135, FALSE, NOW() - INTERVAL '1 day'),
  ('55555555-5555-4555-8555-555555555502'::uuid, '33333333-3333-4333-8333-333333333305'::uuid, 0, FALSE, 7900, 0,   0, FALSE, CURRENT_DATE + INTERVAL '30 minutes'),
  ('55555555-5555-4555-8555-555555555502'::uuid, '33333333-3333-4333-8333-333333333308'::uuid, 1, TRUE,  5200, 0, 140, FALSE, CURRENT_DATE + INTERVAL '45 minutes'),
  ('55555555-5555-4555-8555-555555555502'::uuid, '33333333-3333-4333-8333-333333333311'::uuid, 0, TRUE,  6700, 0, 135, FALSE, CURRENT_DATE + INTERVAL '60 minutes'),
  -- Mert Demir (2/4 = 50% -> realistic variety)
  ('55555555-5555-4555-8555-555555555601'::uuid, '33333333-3333-4333-8333-333333333301'::uuid, 1, TRUE,  7200, 0, 155, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555601'::uuid, '33333333-3333-4333-8333-333333333304'::uuid, 0, FALSE, 8800, 1,   0, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555601'::uuid, '33333333-3333-4333-8333-333333333307'::uuid, 0, TRUE,  6500, 0, 155, FALSE, NOW() - INTERVAL '2 days'),
  ('55555555-5555-4555-8555-555555555601'::uuid, '33333333-3333-4333-8333-333333333312'::uuid, 2, FALSE, 9600, 1,   0, FALSE, NOW() - INTERVAL '2 days')
) AS v(session_id, question_version_id, submitted_option_index, is_correct, response_ms, hints_used, awarded_points, flagged_anomaly, answered_at)
WHERE NOT EXISTS (SELECT 1 FROM session_answers LIMIT 1);
