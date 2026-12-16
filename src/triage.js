// Thinking discernment: decide per message whether the model should think before acting.
// A small, clear edit ("make the submit button blue") runs with thinking off and low effort, so it
// is done in seconds; anything open-ended keeps the session's setting; "think hard" asks for more.
// Purely local and cheap: no extra model call.

const SIMPLE_VERBS = /^(?:please\s+|can you\s+|could you\s+|now\s+|also\s+|just\s+)*(change|make|set|rename|update|replace|add|remove|delete|drop|bump|increase|decrease|reduce|raise|lower|move|swap|switch|turn|edit|tweak|adjust|capitali[sz]e|lowercase|uppercase|correct|fix (?:the |a |this |that )?typo|fix (?:the |a )?spelling|recolou?r|colou?r|center|centre|align|hide|show|wrap|unwrap|comment out|uncomment|insert|append|prepend|put|use|translate|format|indent|sort)\b/i;

const COMPLEX = new RegExp([
  '\\bwhy\\b', '\\bhow (?:do|does|can|should|would|to)\\b', '\\bexplain', '\\bdesign', '\\barchitect', '\\brefactor', '\\brestructure',
  '\\bplan\\b', '\\binvestigat', '\\bdebug', '\\bfigure out', '\\bimplement', '\\bbuild\\b', '\\bscaffold', '\\bset ?up\\b',
  '\\boptimi[sz]', '\\bmigrat', '\\breview', '\\banaly[sz]', '\\bcompare', '\\bresearch', '\\bsecurity', '\\bperformance',
  '\\bbug', '\\bcrash', '\\berror', '\\bfail', '\\bbroken', "\\bdoesn'?t work", '\\bnot working',
  '\\bacross\\b', '\\ball (?:the )?files', '\\bevery (?:file|page|component)', '\\bentire', '\\bwhole (?:project|app|codebase)',
  '\\band then\\b', '\\bstep by step', '\\bfirst\\b.*\\bthen\\b', '\\btests?\\b', '\\bfeature', '\\bintegrat', '\\bauth',
  '\\bdatabase', '\\bschema', '\\bapi\\b', '\\bendpoint',
].join('|'), 'i');

const THINK_HARD = /\b(?:think (?:hard|harder|carefully|deeply|it through|step by step)|ultrathink|reason carefully|take your time)\b/i;

/** What the user typed, without attached files, hook context or system notes. */
export function typedText(content) {
  return String(content ?? '')
    .replace(/<(file|folder|pasted|hook_context|system-note)\b[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/The user has this selected in their editor:\s*/g, '')
    .trim();
}

/**
 * Classify one message: { level: 'simple' | 'normal' | 'deep', reason }.
 *   simple  a short, single, concrete edit: thinking off, low effort
 *   deep    the user asked for careful thought: thinking on, high effort
 *   normal  everything else: the session's own settings
 */
export function triage(content) {
  const text = typedText(content);
  if (THINK_HARD.test(text)) return { level: 'deep', reason: 'asked to think carefully' };
  if (!text) return { level: 'normal', reason: 'empty' };
  const words = text.split(/\s+/).filter(Boolean).length;
  const lines = text.split('\n').filter((l) => l.trim()).length;
  if (words > 30 || lines > 2) return { level: 'normal', reason: 'long request' };
  if (text.includes('?')) return { level: 'normal', reason: 'a question' };
  if (COMPLEX.test(text)) return { level: 'normal', reason: 'open-ended task' };
  // Several separate asks ("change X, add Y and remove Z") are still simple when short, but not a list of tasks.
  if ((text.match(/[,;]| and /g) ?? []).length > 2) return { level: 'normal', reason: 'several tasks' };
  if (!SIMPLE_VERBS.test(text)) return { level: 'normal', reason: 'not a direct edit' };
  return { level: 'simple', reason: 'small, clear edit' };
}

/** Most model requests a "simple" turn makes before thinking goes back to normal. */
export const SIMPLE_STEPS = 6;

/**
 * The thinking and effort for one request of a turn.
 * session: { thinking, effort, autoThinking }; level from triage(); step: request number in the turn.
 */
export function turnSettings(session, level, step = 0) {
  const base = { thinking: session.thinking, effort: session.effort };
  if (session.autoThinking === false) return base;
  if (level === 'simple' && step < SIMPLE_STEPS) return { thinking: false, effort: 'low' };
  if (level === 'deep') return { thinking: true, effort: session.effort === 'max' || session.effort === 'xhigh' ? session.effort : 'high' };
  return base;
}
