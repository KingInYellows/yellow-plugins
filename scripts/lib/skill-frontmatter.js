'use strict';

const YAML = require('yaml');

// Absent or malformed frontmatter contributes no declared alias. Preserve
// the existing text-only visibility fallback for such skills.
function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return null;
  try {
    const data = YAML.parse(match[1]);
    return data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : null;
  } catch {
    return null;
  }
}

/**
 * Whether a SKILL.md can be typed and dispatched by name. Claude Code treats
 * a skill as user-invocable unless its frontmatter sets `user-invocable` to
 * false. Only the frontmatter block is read: a skill body may quote the key
 * in an example. Callers that have parsed the YAML can pass the mapping
 * directly. Use the legacy line check only when no mapping is available.
 */
function isUserInvocableSkill(text, metadata = parseFrontmatter(text)) {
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

module.exports = { isUserInvocableSkill, parseFrontmatter };
