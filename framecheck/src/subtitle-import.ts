import { parseText } from 'media-captions';
import { plainCueText, type Cue } from './review';

export async function parseSubtitles(input: string, format: 'vtt' | 'srt'): Promise<{ cues: Cue[]; skipped: number }> {
  const content = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^[\t ]+$/gm, '').trim();
  const blocks = content.split(/\n{2,}/);
  const candidateBlocks = format === 'vtt'
    ? blocks.slice(1).filter((block) => !/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(block))
    : blocks;
  if (format === 'vtt' && (!/^WEBVTT(?:[\t ].*)?(?:\n|$)/.test(blocks[0]) || blocks[0].includes('-->'))) {
    throw new Error('This .vtt file needs a WEBVTT header followed by a blank line.');
  }

  // Keep accepting either decimal separator on timing lines of imported tracks.
  const compatibleText = content.replace(
    /^[\t ]*([\d:]+[.,]\d+)[\t ]+-->[\t ]+([\d:]+[.,]\d+)(.*)$/gm,
    (_, start: string, end: string, settings: string) => `${start.replace(',', '.')} --> ${end.replace(',', '.')}${settings}`,
  );
  const { cues: parsed } = await parseText(compatibleText, { type: format });
  const cues: Cue[] = parsed.flatMap(({ startTime, endTime, text }, index) => {
    const startMs = Math.round(startTime * 1000);
    const endMs = Math.round(endTime * 1000);
    const raw = text.trim();
    const plainText = plainCueText(text);
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs || !plainText) {
      return [];
    }
    return [{
      id: `cue-${index + 1}`, startMs, endMs, text: plainText,
      ...(raw !== plainText ? { rawText: raw } : {}),
    }];
  });
  if (!cues.length) throw new Error('No valid subtitle cues were found.');
  return { cues: cues.sort((a, b) => a.startMs - b.startMs), skipped: Math.max(0, candidateBlocks.length - cues.length) };
}
