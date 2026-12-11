import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import TsInterpreterVisitor from '../../../app/hooks/interpreter/TsInterpreterVisitor';

import { finalValue, parse, trace } from './helpers';

const codeDir = join(import.meta.dirname, '../../../public/code');
const samples = readdirSync(codeDir).filter(f => f.endsWith('.avp'));

describe('interpreter', () => {
  it.each(samples)('parses and traces bundled algorithm %s', (file) => {
    const source = readFileSync(join(codeDir, file), 'utf8');

    expect(source).toMatch(/^\/\/ .+\r?\n/);

    const steps = trace(source);
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(Array.isArray(step.actions)).toBe(true);
      for (const action of step.actions) {
        if (action.cmd === 'vis_log') {
          expect(action.params.level).not.toBe('error');
        }
      }
    }

    expect(new TsInterpreterVisitor().visit(parse(source))).toBeTypeOf('string');
  });

  it('draws every merge of the bundled merge sort on the table', () => {
    const source = readFileSync(join(codeDir, 'merge_sort.avp'), 'utf8');
    const actions = trace(source).flatMap(step => step.actions);

    const init = actions.filter(a => a.cmd === 'vis_init');
    expect(init).toHaveLength(1);
    const table = [...init[0].params.data!];
    for (const a of actions) {
      if (a.cmd === 'vis_update') table[a.params.index!] = a.params.value;
    }

    // 7 items: runs 0..3 (2 + 2 + 4 writes), 4..6 (2 + 3), then all 7
    expect(actions.filter(a => a.cmd === 'vis_update')).toHaveLength(20);
    expect(table).toEqual([3, 9, 10, 27, 38, 43, 82]);
  });

  it('evaluates arithmetic and assignment operators', () => {
    expect(finalValue('x = 2 + 3 * 4\n', 'x')).toBe(14);
    expect(finalValue('x = 10\nx -= 4\n', 'x')).toBe(6);
    expect(finalValue('x = 10\nx += 4\n', 'x')).toBe(14);
    expect(finalValue('x = 2 ** 3\n', 'x')).toBe(8);
  });

  it('supports break inside loops', () => {
    const src = `total = 0
for (i = 0; i < 10; i += 1):
    if (i == 3):
        break
    end if
    total += 1
end for
`;
    expect(finalValue(src, 'total')).toBe(3);
  });

  it('supports continue inside for loops', () => {
    const src = `total = 0
for (i = 0; i < 5; i += 1):
    if (i == 2):
        continue
    end if
    total += 1
end for
`;
    expect(finalValue(src, 'total')).toBe(4);
  });

  it('supports continue inside while loops', () => {
    const src = `i = 0
total = 0
while (i < 5):
    i += 1
    if (i % 2 == 0):
        continue
    end if
    total += i
end while
`;
    expect(finalValue(src, 'total')).toBe(9);
  });

  it('supports continue inside for-each loops', () => {
    const src = `a = arr[1, 2, 3, 4]
total = 0
for n in a:
    if (n == 2):
        continue
    end if
    total += n
end for
`;
    expect(finalValue(src, 'total')).toBe(8);
  });

  it('emits continue in the generated JavaScript', () => {
    const src = `for (i = 0; i < 5; i += 1):
    continue
end for
`;
    expect(new TsInterpreterVisitor().visit(parse(src))).toContain('continue;');
  });

  it('supports an empty array literal', () => {
    expect(finalValue('a = arr[]\n', 'a')).toEqual([]);
    expect(finalValue('a = arr[\n]\nn = length(a)\n', 'n')).toBe(0);
    expect(new TsInterpreterVisitor().visit(parse('a = arr[]\n')))
      .toContain('a = []');
  });

  it('returns an empty array as a "not found" result', () => {
    // From a real AI Tutor generation (two-pointer two sum)
    const src = `fun Find(a):
    pair = arr[]
    return pair
end fun

a1 = arr[1, 2]
result = Find(a1)
`;
    expect(finalValue(src, 'result')).toEqual([]);
  });
});
