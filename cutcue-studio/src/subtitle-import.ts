import { parseText } from 'media-captions';
import type { Cue } from './review';

function plainCueText(text: string): string {
  return text
    .replace(/<\/?(?:b|i|u|ruby|rt|v|lang|c)(?:[.\s][^>]*)?>|<\d{2}:[\d:.]+>/gi, '')
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (entity) => ({
      '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': '\u00a0', '&lrm;': '\u200e', '&rlm;': '\u200f',
    })[entity] ?? entity)
    .trim();
}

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
    const plainText = plainCueText(text);
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs || !plainText) {
      return [];
    }
    return [{ id: `cue-${index + 1}`, startMs, endMs, text: plainText }];
  });
  if (!cues.length) throw new Error('No valid subtitle cues were found.');
  return { cues: cues.sort((a, b) => a.startMs - b.startMs), skipped: Math.max(0, candidateBlocks.length - cues.length) };
}
