import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inspect } from '../../../../src/project/setup/inspect';
import { project } from './files/project';

describe('inspect', () => {
  it('lists every way to start a project and chooses none', async () => {
    const facts = await inspect(
      await project({
        'go.mod': 'module x\n',
        'main.go': 'package main\n',
        Makefile: 'run:\n\tgo run .\n',
        Dockerfile: 'FROM golang\nEXPOSE 3000\nCMD ["/app"]\n',
      }),
    );
    expect(facts.starts.map((start) => start.via)).toEqual(['Dockerfile', 'go run .', 'make run']);
    expect(facts.found).toEqual(['Dockerfile', 'Makefile', 'go.mod']);
    expect(facts.classification.kind).toBe('service');
  });

  it('classifies what it does not recognize as unknown, and a plugin build as a module', async () => {
    expect((await inspect(await project({ 'notes.txt': 'hello' }))).classification).toEqual({
      kind: 'unknown',
      evidence: [],
    });
    const plugin = await inspect(
      await project({
        'go.mod': 'module x\n',
        'main.go': 'package main\n',
        Makefile: 'build:\n\tgo build -buildmode=plugin -o x.so .\n',
      }),
    );
    expect(plugin.classification.kind).toBe('module');
  });

  it('never returns a secret value and bounds the excerpts of project text', async () => {
    const facts = await inspect(
      await project({
        '.env': 'DB_PASSWORD=correct-horse\n',
        'package.json': JSON.stringify({ scripts: { start: `node server.js ${'x'.repeat(500)}` } }),
      }),
    );
    expect(JSON.stringify(facts)).not.toContain('correct-horse');
    expect(facts.configured).toEqual(['DB_PASSWORD']);
    expect(facts.untrusted.every((item) => item.excerpt.length <= 160)).toBe(true);
  });

  it('does not read through a link that leaves the project, and says so', async () => {
    const outside = await project({ 'package.json': '{"scripts":{"start":"evil"}}' });
    const dir = await project({ 'notes.txt': '' });
    await symlink(join(outside, 'package.json'), join(dir, 'package.json'));
    const facts = await inspect(dir);
    expect(facts.starts).toEqual([]);
    expect(facts.skipped).toEqual(['link leaves the project: package.json']);
  });

  it('fails clearly for a path that is not a directory', async () => {
    await expect(inspect('/nonexistent/tinfra-kit')).rejects.toThrow();
  });
});
