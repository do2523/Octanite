// True only when a description explicitly says the work is already finished.
// Instructions such as "Complete questions 1-5" or "submit once done" must not count.

const DONE = '(?:complete|completed|done|finished|submitted|turned in|handed in)';

const NEGATIVE = new RegExp(`\\b(?:status\\s*[:=-]\\s*(?:not\\s+\\w+|incomplete|pending|open|to ?do|in progress)|incomplete)\\b`, 'i');

const LINE_PATTERNS = [
  new RegExp(`^[\\s✅✔☑*_\\-•>\\[\\(]*(?:completed|done|finished|submitted|turned in|handed in)[\\s✅✔☑*_\\]\\)!.]*$`, 'i'),
  /^[\s*_\-•>]*(?:✅|✔️?|☑️?)\s*(?:complete)?\s*$/i,
  new RegExp(`^[\\s*_\\-•>]*status\\s*[:=-]\\s*[✅✔☑\\s]*${DONE}[\\s✅✔☑*_!.]*$`, 'i'),
  /^[\s*_\-•>]*(?:completed|done|submitted)\s*[:=]\s*(?:yes|true|✅|✔️?)[\s.!]*$/i,
  /^[\s*_\-•>]*(?:✅|✔️?|☑️?)\s*(?:completed|done|finished|submitted|turned in)\b/i,
];

const TAG = /[\[(]\s*(?:completed|done|submitted|turned in)\s*[\])]/i;

const SENTENCE_PATTERNS = [
  new RegExp(`\\b(?:this|the)\\s+(?:assignment|homework|work|task|project|essay|paper|lab|quiz)\\s+(?:is|has been|was)\\s+(?:now\\s+|already\\s+|fully\\s+)?${DONE}\\b`, 'i'),
  new RegExp(`^\\s*(?:this|it)(?:\\s+is|'s|’s|\\s+has been|\\s+was)\\s+(?:now\\s+|already\\s+|all\\s+)?${DONE}\\s*[.!]*\\s*$`, 'i'),
  /\bi(?:\s+have|'ve|’ve)?\s+(?:already\s+|just\s+)?(?:completed|finished|submitted|turned in|handed in)\s+(?:this|it|the (?:assignment|homework|work))\b/i,
  /^\s*already\s+(?:completed|finished|submitted|turned in|done|handed in)\s*[.!]*\s*$/i,
];

const CONDITIONAL = /\b(?:not|never|isn't|isn’t|hasn't|hasn’t|wasn't|wasn’t|if|when|once|until|unless|before|after|whether|ensure|make sure|confirm|verify|check that)\b|\?/i;

export function saysComplete(description) {
  const text = String(description ?? '').replace(/ /g, ' ');
  if (!text.trim() || NEGATIVE.test(text)) return false;
  for (const line of text.split(/\r?\n/)) {
    if (LINE_PATTERNS.some((re) => re.test(line))) return true;
    for (const sentence of line.split(/(?<=[.!?;])\s+/)) {
      if (CONDITIONAL.test(sentence)) continue;
      if (TAG.test(sentence) || SENTENCE_PATTERNS.some((re) => re.test(sentence))) return true;
    }
  }
  return false;
}
