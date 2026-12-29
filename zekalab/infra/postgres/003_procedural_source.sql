-- Allow procedural_engine source tag for dynamically synthesized 4-domain puzzles
ALTER TABLE questions DROP CONSTRAINT IF EXISTS questions_source_check;
ALTER TABLE questions
  ADD CONSTRAINT questions_source_check
  CHECK (source IN ('curated', 'langgraph_ai', 'procedural_raven', 'procedural_engine'));
