import path from 'path';
import TestCaseRepository from '../support/TestCaseRepository.ts';
import type Terminal from '../support/Terminal.ts';
import {NOT_COVERED, type TestCase} from '../types/TestCase.ts';

/**
 * `find:test-case [words...]`: searches the test case log and shows a case in
 * full. Without words it asks what to look for; with several matches it lists
 * them and asks which one to open. `not covered` finds the cases that are only
 * tested by hand.
 */
export default class FindTestCaseCommand {
    constructor(private readonly options: {terminal: Terminal; file: string}) {}

    async handle(words: string[] = []) {
        const {terminal, file} = this.options;
        const repository = new TestCaseRepository(file);

        if (repository.all().length === 0) {
            terminal.warn(`No test cases found in ${path.relative(process.cwd(), file)}. Add one with make:test-case.`);
            return;
        }

        const query =
            words.join(' ') ||
            (await terminal.ask({
                question: 'What are you looking for?',
                hint: 'A module, screen, word, coverage ("not covered") or id. Leave blank to list all.',
            }));
        const matches = repository.search(query);

        if (matches.length === 0) {
            terminal.warn(`No test case matches "${query}".`);
            return;
        }

        const testCase = matches.length === 1 ? matches[0]! : await this.pick(matches);
        this.show(testCase);
    }

    private async pick(matches: TestCase[]): Promise<TestCase> {
        const {terminal} = this.options;

        terminal.line();
        terminal.table({
            headers: ['ID', 'Module', 'Screens', 'Title', 'Covered by', 'Tested'],
            rows: matches.map(testCase => [
                `#${testCase.id}`,
                testCase.module,
                testCase.screens.join(', '),
                testCase.title,
                testCase.coveredBy.join(', ') || NOT_COVERED,
                testCase.tested ? 'yes' : 'no',
            ]),
        });

        const labels = matches.map(testCase => `#${testCase.id} ${testCase.module}: ${testCase.title}`);
        const selected = await terminal.choice({question: 'Which test case do you want to see?', options: labels});
        return matches[labels.indexOf(selected)]!;
    }

    private show(testCase: TestCase) {
        const {terminal, file} = this.options;

        terminal.line();
        terminal.line(`  ${terminal.style('bold', `#${testCase.id} ${testCase.title}`)}`);
        terminal.line();
        terminal.details([
            ['Module', testCase.module],
            ['Screens', testCase.screens.join(', ')],
            ['Covered by', testCase.coveredBy.join(', ') || NOT_COVERED],
            ['Tested', testCase.tested ? 'yes' : 'no'],
            ['Created by', testCase.createdBy],
            ['Created at', testCase.createdAt],
            ['Location', `${path.relative(process.cwd(), file)}:${testCase.line}`],
        ]);
        terminal.line();
        terminal.line(`  ${terminal.style('green', 'Steps')}`);
        testCase.steps.forEach((step, index) => terminal.line(`  ${index + 1}. ${step}`));
        terminal.line();
        terminal.line(`  ${terminal.style('green', 'Expected result')}`);
        testCase.expectedResult.split('\n').forEach(line => terminal.line(`  ${line}`));
        terminal.line();
    }
}
