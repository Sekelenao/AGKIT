import { join } from 'node:path';
import type { TemplateSkill } from '../../template/template-module.js';
import type { RenderedFile } from '../rendered-file.js';
import type { SkillHandler } from '../skill-handler.js';
import { RenderedFileWriter } from './rendered-file-writer.js';

export class DirectorySkillHandler implements SkillHandler {
  private readonly skillsRootDir: string;
  private readonly fileWriter: RenderedFileWriter;

  constructor(
    skillsRootDir: string,
    fileWriter: RenderedFileWriter = new RenderedFileWriter(),
  ) {
    this.skillsRootDir = skillsRootDir;
    this.fileWriter = fileWriter;
  }

  render(skill: TemplateSkill): readonly RenderedFile[] {
    const entryContent = this.formatSkillMarkdown(skill);
    const files: RenderedFile[] = [
      {
        relativePath: join(this.skillsRootDir, skill.name, 'SKILL.md'),
        content: entryContent,
      },
    ];

    for (const companion of skill.companionFiles) {
      const segments = companion.relativePath
        .split('/')
        .filter((segment) => segment.length > 0);
      files.push({
        relativePath: join(this.skillsRootDir, skill.name, ...segments),
        content: companion.content,
        ...(companion.mode !== undefined ? { mode: companion.mode } : {}),
      });
    }

    return files;
  }

  async write(
    targetDir: string,
    skill: TemplateSkill,
  ): Promise<readonly RenderedFile[]> {
    const rendered = this.render(skill);
    return this.fileWriter.writeAll(targetDir, rendered);
  }

  private formatSkillMarkdown(skill: TemplateSkill): string {
    const body = skill.instructions.replace(/\r\n/g, '\n').trim();
    const frontmatter = [
      '---',
      `name: ${skill.name}`,
      `description: ${JSON.stringify(skill.description)}`,
      '---',
    ].join('\n');

    return body.length > 0 ? `${frontmatter}\n\n${body}\n` : `${frontmatter}\n`;
  }
}
