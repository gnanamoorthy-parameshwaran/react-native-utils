import fs from 'fs';
import os from 'os';
import path from 'path';
import {PassThrough} from 'stream';

import FindDecisionCommand from '../commands/FindDecisionCommand.ts';
import FindTestCaseCommand from '../commands/FindTestCaseCommand.ts';
import MakeDecisionCommand from '../commands/MakeDecisionCommand.ts';
import MakeModuleCommand from '../commands/MakeModuleCommand.ts';
import MakeScreenCommand from '../commands/MakeScreenCommand.ts';
import MakeTestCaseCommand from '../commands/MakeTestCaseCommand.ts';
import DateUtil from '../support/DateUtil.ts';
import DecisionRepository from '../support/DecisionRepository.ts';
import ModuleRepository from '../support/ModuleRepository.ts';
import TestCaseRepository from '../support/TestCaseRepository.ts';
import Terminal from '../support/Terminal.ts';
import type {NewDecision} from '../types/Decision.ts';
import type {NewTestCase} from '../types/TestCase.ts';

const decision: NewDecision = {
    module: 'Auth',
    title: 'Store tokens: in the keychain',
    description: 'Tokens go in the keychain.\n\nAsyncStorage is not encrypted.',
    status: 'approved',
    decidedBy: 'Jane',
    decidedAt: '2026-11-01',
    approvedAt: '2026-11-03',
};

const testCase: NewTestCase = {
    module: 'Auth',
    screens: ['Login'],
    title: 'Wrong password',
    steps: ['Open the Login screen.', 'Enter a wrong password and tap Sign in.'],
    expectedResult: 'An error appears under the password field.',
    coveredBy: [],
    createdBy: 'Jane',
    createdAt: '2026-11-14',
};

/** Runs a command against piped answers and returns everything it printed. */
async function run({answers, command}: {answers: string[]; command: (terminal: Terminal) => Promise<void>}) {
    const input = new PassThrough();
    const output = new PassThrough();
    let printed = '';
    output.on('data', chunk => (printed += chunk));

    const terminal = new Terminal({input, output});
    input.end(answers.map(answer => `${answer}\n`).join(''));
    try {
        await command(terminal);
    } finally {
        terminal.close();
    }
    return printed;
}

let directory: string;
let modulesFile: string;
let decisionsFile: string;
let testCasesFile: string;

beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'project-docs-'));
    modulesFile = path.join(directory, 'docs/modules.md');
    decisionsFile = path.join(directory, 'docs/decisions.md');
    testCasesFile = path.join(directory, 'docs/test-cases.md');
});

afterEach(() => {
    fs.rmSync(directory, {recursive: true, force: true});
    process.exitCode = 0;
});

describe('modules', () => {
    it('keeps modules and their screens sorted in one file and rejects duplicates', () => {
        const modules = new ModuleRepository(modulesFile);
        modules.addModule('Payments');
        modules.addModule('Auth');
        modules.addScreen({module: 'auth', screen: 'Login'});
        modules.addScreen({module: 'Auth', screen: 'Forgot password'});

        expect(fs.readFileSync(modulesFile, 'utf-8')).toBe('# Modules\n\n## Auth\n\n- Forgot password\n- Login\n\n## Payments\n');
        expect(modules.all()).toEqual([
            {name: 'Auth', screens: ['Forgot password', 'Login']},
            {name: 'Payments', screens: []},
        ]);
        expect(() => modules.addModule('AUTH')).toThrow('already exists');
        expect(() => modules.addScreen({module: 'Auth', screen: 'login'})).toThrow('already exists in Auth');
        expect(() => modules.addScreen({module: 'Profile', screen: 'Edit'})).toThrow('does not exist');
    });

    it('make:module and make:screen take the name as an argument or ask for it', async () => {
        await run({answers: [], command: terminal => new MakeModuleCommand({terminal, modulesFile}).handle(['Auth'])});
        const module = await run({answers: ['auth', 'Payments'], command: terminal => new MakeModuleCommand({terminal, modulesFile}).handle()});
        await run({answers: ['1'], command: terminal => new MakeScreenCommand({terminal, modulesFile}).handle(['Login'])});
        const screen = await run({
            answers: ['Auth', 'login', 'Sign up'],
            command: terminal => new MakeScreenCommand({terminal, modulesFile}).handle(),
        });

        expect(module).toContain('The module "auth" already exists.');
        expect(screen).toContain('The screen "login" already exists in Auth.');
        expect(screen).toContain('Screen [Sign up] added to Auth');
        expect(new ModuleRepository(modulesFile).all()).toEqual([
            {name: 'Auth', screens: ['Login', 'Sign up']},
            {name: 'Payments', screens: []},
        ]);
    });

    it('make:screen stops when there are no modules yet', async () => {
        const printed = await run({answers: [], command: terminal => new MakeScreenCommand({terminal, modulesFile}).handle(['Login'])});
        expect(printed).toContain('Add one with make:module first.');
    });
});

describe('decisions', () => {
    it('appends decisions to one file with sequential ids and reads them back', () => {
        const repository = new DecisionRepository(decisionsFile);
        const first = repository.create(decision);
        repository.create({...decision, module: 'Payments', title: 'Use Stripe', description: 'Cards only.', approvedAt: undefined});

        const content = fs.readFileSync(decisionsFile, 'utf-8');
        expect(content.startsWith('# Decision log\n\n## #1 Store tokens: in the keychain\n\n- **Module:** Auth\n')).toBe(true);
        expect(content.endsWith('- **Approved at:** -\n\nCards only.\n')).toBe(true);
        expect(first).toEqual({...decision, id: 1, line: 3});
        expect(repository.all()[1]).toMatchObject({id: 2, approvedAt: undefined, description: 'Cards only.'});
    });

    it('searches by words, module and id', () => {
        const repository = new DecisionRepository(decisionsFile);
        repository.create(decision);
        repository.create({...decision, module: 'Payments', title: 'Use Stripe', description: 'Cards only.'});

        expect(repository.search('keychain AUTH').map(d => d.id)).toEqual([1]);
        expect(repository.search('#2').map(d => d.id)).toEqual([2]);
        expect(repository.search('')).toHaveLength(2);
        expect(repository.search('keychain stripe')).toEqual([]);
    });

    it('validates dates', () => {
        expect(DateUtil.isValid('2026-02-28')).toBe(true);
        expect(DateUtil.isValid('2026-02-30')).toBe(false);
        expect(DateUtil.isValid('28-02-2026')).toBe(false);
    });

    it('make:decision asks each question, re-asks invalid answers and writes the decision', async () => {
        new ModuleRepository(modulesFile).addModule('Auth');
        new DecisionRepository(decisionsFile).create(decision);

        const answers = [
            'auth',
            'Refresh tokens silently',
            'Refresh on 401.',
            'Retry once.',
            '',
            'nope',
            '2',
            '',
            '2026-13-01',
            '2026-11-10',
            '2026-11-09',
            '',
        ];
        const printed = await run({
            answers,
            command: terminal =>
                new MakeDecisionCommand({terminal, file: decisionsFile, modulesFile, defaultAuthor: 'Jane', today: '2026-11-14'}).handle(),
        });

        expect(printed).toContain('[1] Auth');
        expect(printed).toContain('"nope" is not one of the options.');
        expect(printed).toContain('Enter a date as YYYY-MM-DD.');
        expect(printed).toContain("can't be before the decision date");
        expect(printed).toMatch(/Decision #2 added to \[.*decisions\.md:\d+\]/);
        expect(new DecisionRepository(decisionsFile).all()[1]).toMatchObject({
            id: 2,
            module: 'Auth',
            title: 'Refresh tokens silently',
            description: 'Refresh on 401.\nRetry once.',
            status: 'approved',
            decidedBy: 'Jane',
            decidedAt: '2026-11-10',
            approvedAt: '2026-11-14',
        });
    });

    it('make:decision stops when there are no modules yet', async () => {
        const printed = await run({answers: [], command: terminal => new MakeDecisionCommand({terminal, file: decisionsFile, modulesFile}).handle()});

        expect(printed).toContain('Add one with make:module first.');
        expect(fs.existsSync(decisionsFile)).toBe(false);
    });

    it('find:decision lists several matches and shows the chosen one', async () => {
        const repository = new DecisionRepository(decisionsFile);
        repository.create(decision);
        repository.create({...decision, title: 'Log out on 403', description: 'Clear the session.'});

        const printed = await run({answers: ['auth', '2'], command: terminal => new FindDecisionCommand({terminal, file: decisionsFile}).handle()});

        expect(printed).toContain('| #1 | Auth   | Store tokens: in the keychain |');
        expect(printed).toContain('#2 Log out on 403');
        expect(printed).toMatch(/Approved at \.+ 2026-11-03/);
        expect(printed).toContain('  Clear the session.');
    });

    it('find:decision opens a single match directly and reports no matches', async () => {
        new DecisionRepository(decisionsFile).create(decision);

        const single = await run({answers: [], command: terminal => new FindDecisionCommand({terminal, file: decisionsFile}).handle(['keychain'])});
        expect(single).toContain('#1 Store tokens: in the keychain');

        const none = await run({answers: [], command: terminal => new FindDecisionCommand({terminal, file: decisionsFile}).handle(['stripe'])});
        expect(none).toContain('No decision matches "stripe".');
    });
});

describe('test cases', () => {
    it('writes each case in full under a checklist that keeps ticks', () => {
        const repository = new TestCaseRepository(testCasesFile);
        repository.create(testCase);
        fs.writeFileSync(testCasesFile, fs.readFileSync(testCasesFile, 'utf-8').replace('- [ ] #1', '- [x] #1'));
        repository.create({...testCase, screens: ['Login', 'Sign up'], title: 'Empty email', coveredBy: ['Unit test', 'Maestro (E2E)']});

        expect(fs.readFileSync(testCasesFile, 'utf-8')).toBe(
            [
                '# Test cases',
                '',
                '## Checklist',
                '',
                '- [x] #1 Auth › Login: Wrong password',
                '- [ ] #2 Auth › Login, Sign up: Empty email',
                '',
                '## #1 Wrong password',
                '',
                '- **Module:** Auth',
                '- **Screens:** Login',
                '- **Covered by:** Not covered',
                '- **Created by:** Jane',
                '- **Created at:** 2026-11-14',
                '',
                '### Steps',
                '',
                '1. Open the Login screen.',
                '2. Enter a wrong password and tap Sign in.',
                '',
                '### Expected result',
                '',
                'An error appears under the password field.',
                '',
                '## #2 Empty email',
                '',
                '- **Module:** Auth',
                '- **Screens:** Login, Sign up',
                '- **Covered by:** Unit test, Maestro (E2E)',
                '- **Created by:** Jane',
                '- **Created at:** 2026-11-14',
                '',
                '### Steps',
                '',
                '1. Open the Login screen.',
                '2. Enter a wrong password and tap Sign in.',
                '',
                '### Expected result',
                '',
                'An error appears under the password field.',
                '',
            ].join('\n'),
        );
        expect(repository.all()).toEqual([
            {...testCase, id: 1, tested: true, line: 8},
            {
                ...testCase,
                id: 2,
                screens: ['Login', 'Sign up'],
                title: 'Empty email',
                coveredBy: ['Unit test', 'Maestro (E2E)'],
                tested: false,
                line: 25,
            },
        ]);
        expect(repository.search('not covered').map(t => t.id)).toEqual([1]);
        expect(repository.search('maestro sign').map(t => t.id)).toEqual([2]);
    });

    it('make:test-case picks the module, ticks screens and coverage, and appends the case', async () => {
        const modules = new ModuleRepository(modulesFile);
        modules.addModule('Auth');
        modules.addScreen({module: 'Auth', screen: 'Login'});
        modules.addScreen({module: 'Auth', screen: 'Sign up'});

        const answers = [
            'Auth',
            '',
            'Login, 9',
            '2, 1',
            'Empty email',
            '1. Open Sign up.',
            '- Tap Continue.',
            '',
            'A required error shows.',
            '',
            '3',
            '',
            '',
        ];
        const printed = await run({
            answers,
            command: terminal =>
                new MakeTestCaseCommand({terminal, file: testCasesFile, modulesFile, defaultAuthor: 'Jane', today: '2026-11-14'}).handle(),
        });

        expect(printed).toContain('Choose at least one.');
        expect(printed).toContain('"9" is not one of the options.');
        expect(printed).toMatch(/Test case #1 added to \[.*test-cases\.md:7\]/);
        expect(new TestCaseRepository(testCasesFile).all()[0]).toMatchObject({
            module: 'Auth',
            screens: ['Login', 'Sign up'],
            title: 'Empty email',
            steps: ['Open Sign up.', 'Tap Continue.'],
            expectedResult: 'A required error shows.',
            coveredBy: ['Maestro (E2E)'],
            createdBy: 'Jane',
            createdAt: '2026-11-14',
        });
    });

    it('make:test-case stops when the module has no screens', async () => {
        new ModuleRepository(modulesFile).addModule('Auth');
        const printed = await run({
            answers: ['1'],
            command: terminal => new MakeTestCaseCommand({terminal, file: testCasesFile, modulesFile}).handle(),
        });

        expect(printed).toContain('Auth has no screens yet. Add one with make:screen first.');
        expect(fs.existsSync(testCasesFile)).toBe(false);
    });

    it('find:test-case lists matches and shows the chosen case with its steps', async () => {
        const repository = new TestCaseRepository(testCasesFile);
        repository.create(testCase);
        repository.create({...testCase, title: 'Empty email', coveredBy: ['Unit test']});

        const printed = await run({answers: ['login', '1'], command: terminal => new FindTestCaseCommand({terminal, file: testCasesFile}).handle()});

        expect(printed).toContain('| #2 | Auth   | Login   | Empty email    | Unit test   | no     |');
        expect(printed).toMatch(/Covered by \.+ Not covered/);
        expect(printed).toContain('  2. Enter a wrong password and tap Sign in.');
        expect(printed).toContain('  An error appears under the password field.');
    });
});

describe('terminal', () => {
    function fakeTerminal() {
        const input = Object.assign(new PassThrough(), {isTTY: true, setRawMode: jest.fn()});
        const output = Object.assign(new PassThrough(), {isTTY: true, columns: 80});
        let printed = '';
        output.on('data', chunk => (printed += chunk));
        return {input, terminal: new Terminal({input, output}), printed: () => printed};
    }

    it('shows a choice as an arrow-key dropdown that filters as you type', async () => {
        const {input, terminal, printed} = fakeTerminal();
        const options = ['Auth', 'Payments', 'Profile'];

        const moved = terminal.choice({question: 'Module?', options, defaultValue: 'Payments'});
        input.write('\x1b[B');
        input.write('\r');
        expect(await moved).toBe('Profile');
        expect(input.setRawMode).toHaveBeenLastCalledWith(false);

        const filtered = terminal.choice({question: 'Module?', options});
        input.write('pay');
        input.write('\r');
        expect(await filtered).toBe('Payments');

        terminal.close();
        expect(printed()).toContain('↑/↓ to move');
        expect(printed()).toContain('Filter: pay');
        expect(printed()).toContain(' > Payments');
    });

    it('ticks several options with Space and requires one when asked to', async () => {
        const {input, terminal, printed} = fakeTerminal();

        const picked = terminal.multiChoice({question: 'Screens?', options: ['Login', 'Sign up', 'Profile'], required: true});
        input.write('\r');
        input.write(' ');
        input.write('\x1b[B');
        input.write('\x1b[B');
        input.write(' ');
        input.write('\r');
        expect(await picked).toEqual(['Login', 'Profile']);

        const none = terminal.multiChoice({question: 'Coverage?', options: ['Unit test']});
        input.write('\r');
        expect(await none).toEqual([]);

        terminal.close();
        expect(printed()).toContain('Tick at least one with Space.');
        expect(printed()).toContain('◉ Login');
        expect(printed()).toContain(' > Login, Profile');
    });
});
