import path from 'path';
import DateUtil from '../support/DateUtil.ts';
import ModuleRepository from '../support/ModuleRepository.ts';
import TestCaseRepository from '../support/TestCaseRepository.ts';
import type Terminal from '../support/Terminal.ts';
import {COVERAGE_TYPES} from '../types/TestCase.ts';

type MakeTestCaseOptions = {
    terminal: Terminal;
    /** The test case log Markdown file. */
    file: string;
    modulesFile: string;
    /** Suggested answer for "Who wrote it?", usually `git config user.name`. */
    defaultAuthor?: string;
    today?: string;
};

/**
 * `make:test-case`: asks for a manual test case and appends it to the test
 * case log, adding it to the file's checklist. The module and its screens are
 * picked from the shared modules file, so it stops when the module list is
 * empty or the chosen module has no screens yet.
 */
export default class MakeTestCaseCommand {
    constructor(private readonly options: MakeTestCaseOptions) {}

    async handle() {
        const {terminal, file, modulesFile, defaultAuthor, today = DateUtil.today()} = this.options;
        const modules = new ModuleRepository(modulesFile);
        const relative = (target: string) => path.relative(process.cwd(), target);

        if (modules.names().length === 0) {
            terminal.error(`No modules in ${relative(modulesFile)} yet. Add one with make:module first.`);
            process.exitCode = 1;
            return;
        }

        const module = modules.find(await terminal.choice({question: 'Which module does this test case belong to?', options: modules.names()}))!;
        if (module.screens.length === 0) {
            terminal.error(`${module.name} has no screens yet. Add one with make:screen first.`);
            process.exitCode = 1;
            return;
        }

        const screens = await terminal.multiChoice({question: 'Which screens does it test?', options: module.screens, required: true});
        const title = await terminal.ask({question: 'What is the title of the test case?', required: true});
        const steps = await terminal.textarea({question: 'What are the steps? One step per line', required: true});
        const expectedResult = await terminal.textarea({question: 'What is the expected result?', required: true});
        const coveredBy = await terminal.multiChoice({
            question: 'Which automated tests cover it?',
            options: COVERAGE_TYPES,
            hint: terminal.interactive
                ? 'Tick none if it is only tested by hand.'
                : 'Separate several with commas; leave blank if it is only tested by hand.',
        });
        const createdBy = await terminal.ask({question: 'Who wrote it?', defaultValue: defaultAuthor, required: true});
        const createdAt = await terminal.ask({
            question: 'When was it written? (YYYY-MM-DD)',
            defaultValue: today,
            required: true,
            validate: answer => (DateUtil.isValid(answer) ? undefined : 'Enter a date as YYYY-MM-DD.'),
        });

        const testCase = new TestCaseRepository(file).create({
            module: module.name,
            screens,
            title,
            steps: steps.split('\n').map(step => step.replace(/^\s*(\d+[.)]|[-*])\s+/, '').trim()),
            expectedResult,
            coveredBy,
            createdBy,
            createdAt,
        });
        terminal.info(`Test case #${testCase.id} added to [${relative(file)}:${testCase.line}].`);
    }
}
