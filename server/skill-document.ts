import { parseDocument } from 'yaml';

export function parseSkillDocument(value:unknown) {
  if (typeof value !== 'string' || value.length > 25_000 || Buffer.byteLength(value) > 48_000 || value.includes('\0')) {
    throw new Error('Use a UTF-8 SKILL.md document up to 48 KB.');
  }
  const parts = /^\uFEFF?---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/.exec(value);
  if (!parts || !parts[2].trim()) throw new Error('SKILL.md requires YAML frontmatter and an instruction body.');
  const document = parseDocument(parts[1], { uniqueKeys:true });
  if (document.errors.length || document.warnings.length) throw new Error('SKILL.md contains unsupported YAML.');
  let frontmatter:unknown;
  try { frontmatter = document.toJS({ maxAliasCount:0 }); }
  catch { throw new Error('YAML aliases are not supported in SKILL.md.'); }
  if (!frontmatter || typeof frontmatter !== 'object' || Array.isArray(frontmatter)) throw new Error('Invalid SKILL.md frontmatter.');
  const { name,description,metadata } = frontmatter as Record<string,unknown>;
  if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64
      || typeof description !== 'string' || !description.trim() || description.length > 1024
      || !metadata || typeof metadata !== 'object' || Array.isArray(metadata)
      || Object.values(metadata).some(field => typeof field !== 'string')) {
    throw new Error('Provide an Agent Skills name, description, and string-valued Acuity metadata.');
  }
  return { name,description,instructions:parts[2].trim(),metadata:metadata as Record<string,string> };
}

export function metadataList(value?:string) {
  return (value ?? '').split(',').map(item => item.trim()).filter(Boolean);
}
