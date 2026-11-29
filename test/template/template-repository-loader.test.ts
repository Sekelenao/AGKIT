import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TemplateRepositoryError } from '../../src/template/template-repository-error.js';
import { TemplateRepositoryLoader } from '../../src/template/template-repository-loader.js';

async function writeRepoFile(repoDir: string, relativePath: string, content: string): Promise<void> {
  const fullPath = join(repoDir, relativePath);
  await mkdir(join(fullPath, '..'), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

describe('TemplateRepositoryLoader', () => {
  const loader = new TemplateRepositoryLoader();
  let repoDir: string;

  beforeEach(async () => {
    repoDir = await mkdtemp(join(tmpdir(), 'agkit-template-loader-'));
  });

  afterEach(async () => {
    await rm(repoDir, { recursive: true, force: true });
  });

  it('discovers modules with ROOT.md, JSON+MD skills with companion files, and JSON+MD agents sorted by ID', async () => {
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({
        display_name: 'Base',
        description: 'Company baseline',
      }),
    );
    await writeRepoFile(repoDir, join('modules', 'base', 'ROOT.md'), '# Base Guide\n');
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'git', 'skill.json'),
      JSON.stringify({ description: 'Git commit conventions' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'git', 'SKILL.md'),
      '# Git Skill\n',
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'git', 'references', 'examples.md'),
      '# Examples\n',
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'agent.json'),
      JSON.stringify({
        display_name: 'Code Reviewer',
        description: 'Reviews pull requests',
        mode: 'subagent',
        capabilities: ['read', 'skill'],
        skills: ['git'],
      }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'PROMPT.md'),
      '# Reviewer\n',
    );

    await writeRepoFile(
      repoDir,
      join('modules', 'flink', 'module.json'),
      JSON.stringify({
        display_name: 'Apache Flink',
        description: 'Flink streaming conventions',
      }),
    );

    const modules = await loader.loadAll(repoDir);

    expect(modules).toEqual([
      {
        id: 'base',
        displayName: 'Base',
        description: 'Company baseline',
        rootInstructions: '# Base Guide\n',
        skills: [
          {
            name: 'git',
            description: 'Git commit conventions',
            instructions: '# Git Skill\n',
            companionFiles: [
              {
                relativePath: 'references/examples.md',
                content: '# Examples\n',
                mode: expect.any(Number),
              },
            ],
          },
        ],
        agents: [
          {
            name: 'reviewer',
            displayName: 'Code Reviewer',
            description: 'Reviews pull requests',
            mode: 'subagent',
            capabilities: ['read', 'skill'],
            skills: ['git'],
            prompt: '# Reviewer\n',
          },
        ],
      },
      {
        id: 'flink',
        displayName: 'Apache Flink',
        description: 'Flink streaming conventions',
        rootInstructions: undefined,
        skills: [],
        agents: [],
      },
    ]);
  });

  it('throws TemplateRepositoryError when modules/ directory is missing', async () => {
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it.each(['BadName', 'java_base', '-leading', 'trailing-'])(
    'throws TemplateRepositoryError for non-kebab-case module directory "%s"',
    async (invalidDirName) => {
      await writeRepoFile(
        repoDir,
        join('modules', invalidDirName, 'module.json'),
        JSON.stringify({ display_name: 'Invalid', description: 'Invalid ID' }),
      );

      await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
    },
  );

  it('throws TemplateRepositoryError when a module is missing module.json', async () => {
    await mkdir(join(repoDir, 'modules', 'base'), { recursive: true });

    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it('throws TemplateRepositoryError when module.json is invalid JSON or fails schema validation', async () => {
    await writeRepoFile(repoDir, join('modules', 'base', 'module.json'), '{bad-json');
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({ display_name: 'Base', description: '   ' }),
    );
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it('throws TemplateRepositoryError when a skill directory is missing skill.json or SKILL.md', async () => {
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({ display_name: 'Base', description: 'Base' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'broken', 'SKILL.md'),
      '# Missing skill.json\n',
    );
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'broken', 'skill.json'),
      JSON.stringify({ description: 'Broken skill' }),
    );
    await rm(join(repoDir, 'modules', 'base', 'skills', 'broken', 'SKILL.md'));
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it('throws TemplateRepositoryError when an agent directory has invalid capabilities or missing PROMPT.md', async () => {
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({ display_name: 'Base', description: 'Base' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'agent.json'),
      JSON.stringify({
        display_name: 'Reviewer',
        description: 'Reviews code',
        capabilities: ['invalid-capability'],
      }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'PROMPT.md'),
      '# Reviewer\n',
    );
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'agent.json'),
      JSON.stringify({
        display_name: 'Reviewer',
        description: 'Reviews code',
        mode: 'invalid-mode',
      }),
    );
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'agent.json'),
      JSON.stringify({
        display_name: 'Reviewer',
        description: 'Reviews code',
        skills: ['Not_Kebab'],
      }),
    );
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'agents', 'reviewer', 'agent.json'),
      JSON.stringify({
        display_name: 'Reviewer',
        description: 'Reviews code',
      }),
    );
    await rm(join(repoDir, 'modules', 'base', 'agents', 'reviewer', 'PROMPT.md'));
    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it('throws TemplateRepositoryError when a module file or skill companion file is a symlink', async () => {
    const outsideFile = join(repoDir, 'secret.txt');
    await writeFile(outsideFile, 'secret', 'utf8');
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({ display_name: 'Base', description: 'Base' }),
    );
    await symlink(outsideFile, join(repoDir, 'modules', 'base', 'ROOT.md'));

    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);

    await rm(join(repoDir, 'modules', 'base', 'ROOT.md'));
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'git', 'skill.json'),
      JSON.stringify({ description: 'Git' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'git', 'SKILL.md'),
      '# Git\n',
    );
    await symlink(outsideFile, join(repoDir, 'modules', 'base', 'skills', 'git', 'leak.txt'));

    await expect(loader.loadAll(repoDir)).rejects.toThrow(TemplateRepositoryError);
  });

  it('preserves file mode on loaded skill companion files', async () => {
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'module.json'),
      JSON.stringify({ display_name: 'Base', description: 'Base' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'inspector', 'skill.json'),
      JSON.stringify({ description: 'Inspector' }),
    );
    await writeRepoFile(
      repoDir,
      join('modules', 'base', 'skills', 'inspector', 'SKILL.md'),
      '# Inspector\n',
    );
    const scriptPath = join(repoDir, 'modules', 'base', 'skills', 'inspector', 'scripts', 'run.py');
    await writeRepoFile(repoDir, join('modules', 'base', 'skills', 'inspector', 'scripts', 'run.py'), '#!/usr/bin/env python3\n');
    if (process.platform !== 'win32') {
      await chmod(scriptPath, 0o755);
    }

    const modules = await loader.loadAll(repoDir);
    const scriptFile = modules[0]?.skills[0]?.companionFiles[0];
    expect(scriptFile?.relativePath).toBe('scripts/run.py');
    if (process.platform !== 'win32') {
      expect(scriptFile?.mode).toBe(0o755);
    }
  });
});
