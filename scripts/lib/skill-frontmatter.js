'use strict';

/**
 * Whether a SKILL.md can be typed and dispatched by name. Claude Code treats
 * a skill as user-invocable unless its frontmatter sets `user-invocable` to
 * false. Only the frontmatter block is read: a skill body may quote the key
 * in an example. Callers that have parsed the YAML can pass the mapping
 * directly. Keep the original line check for text-only callers and when
 * malformed YAML prevents a mapping from being read.
 */
function isUserInvocableSkill(text, metadata = null) {
  if (metadata) {
    const value = metadata['user-invocable'];
    return value !== false && !(typeof value === 'string' && value.toLowerCase() === 'false');
  }
  const frontmatter =
    (text.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
  const line = frontmatter.match(/^user-invocable:[ \t]*(.*)$/m);
  if (!line) return true;
  const value = line[1]
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .toLowerCase();
  return value !== 'false';
}

module.exports = { isUserInvocableSkill };
