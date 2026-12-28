import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {describe, it} from 'node:test';
import {parseWorktrees} from './worktrees.ts';

const context = {ci: false, repos: ['didactika/demo']};

describe('DOCS_WORKTREES', () => {
    it('reads the folder of each branch, a drive letter included', () => {
        assert.deepEqual(parseWorktrees('didactika/demo:main=C:/a,didactika/demo:MOODLE_405_STABLE=../b', context), {
            'didactika/demo': {main: resolve('C:/a'), MOODLE_405_STABLE: resolve('../b')},
        });
        assert.deepEqual(parseWorktrees('', {...context, ci: true}), {});
    });

    it('is refused in CI, for an unknown repository and when it is badly written', () => {
        assert.throws(() => parseWorktrees('didactika/demo:main=a', {...context, ci: true}), /CI/);
        assert.throws(() => parseWorktrees('didactika/other:main=a', context), /not in the manifest/);
        assert.throws(() => parseWorktrees('demo=a', context), /owner\/repo:branch=folder/);
    });
});
