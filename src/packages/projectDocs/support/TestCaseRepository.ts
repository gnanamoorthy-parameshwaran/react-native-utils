import LogRepository from './LogRepository.ts';
import MarkdownLog from './MarkdownLog.ts';
import {NOT_COVERED, type NewTestCase, type TestCase} from '../types/TestCase.ts';

const CHECKLIST_HEADING = '## Checklist';
const CHECKLIST_ITEM = /^- \[([ xX])\] #(\d+) /;

/**
 * The test case log (`docs/test-cases.md` by default), written for manual
 * testers. It opens with a `## Checklist` of every case as a task list item
 * (`- [ ] #1 Auth › Login: Wrong password`) that a tester ticks as they go;
 * each case then follows in full with numbered steps and the expected result:
 *
 *     ## #1 Wrong password
 *
 *     - **Module:** Auth
 *     - **Screens:** Login
 *     - **Covered by:** Not covered
 *     ...
 *
 *     ### Steps
 *
 *     1. Open the Login screen.
 *
 *     ### Expected result
 *
 *     An error appears under the password field.
 *
 * The checklist is rebuilt after every new case; ticks already in it are kept.
 */
export default class TestCaseRepository extends LogRepository<TestCase, NewTestCase> {
    protected readonly header = '# Test cases\n';

    protected serialize(testCase: NewTestCase & {id: number}): string {
        return [
            `## #${testCase.id} ${testCase.title}`,
            '',
            MarkdownLog.field({label: 'Module', value: testCase.module}),
            MarkdownLog.field({label: 'Screens', value: testCase.screens.join(', ')}),
            MarkdownLog.field({label: 'Covered by', value: testCase.coveredBy.join(', ') || NOT_COVERED}),
            MarkdownLog.field({label: 'Created by', value: testCase.createdBy}),
            MarkdownLog.field({label: 'Created at', value: testCase.createdAt}),
            '',
            '### Steps',
            '',
            ...testCase.steps.map((step, index) => `${index + 1}. ${step}`),
            '',
            '### Expected result',
            '',
            testCase.expectedResult.trim(),
            '',
        ].join('\n');
    }

    protected parse(content: string): TestCase[] {
        const ticked = TestCaseRepository.ticked(content);

        return MarkdownLog.sections(content).map(({id, title, body, line}) => {
            const {values, rest} = MarkdownLog.fields(body);
            const subsections = TestCaseRepository.subsections(body.slice(rest));
            const list = (label: string) =>
                (values.get(label) ?? '')
                    .split(',')
                    .map(item => item.trim())
                    .filter(Boolean);
            const coveredBy = list('Covered by').filter(item => item !== NOT_COVERED);

            return {
                id,
                title,
                module: values.get('Module') ?? '',
                screens: list('Screens'),
                coveredBy,
                createdBy: values.get('Created by') ?? '',
                createdAt: values.get('Created at') ?? '',
                steps: (subsections.get('steps') ?? []).flatMap(step => /^\d+\.\s+(.*)$/.exec(step)?.[1] ?? []),
                expectedResult: (subsections.get('expected result') ?? []).join('\n').trim(),
                tested: ticked.has(id),
                line,
            };
        });
    }

    protected searchTexts(testCase: TestCase): string[] {
        return [
            testCase.module,
            ...testCase.screens,
            testCase.title,
            ...testCase.steps,
            testCase.expectedResult,
            ...(testCase.coveredBy.length ? testCase.coveredBy : [NOT_COVERED]),
            testCase.createdBy,
        ];
    }

    /** Replaces (or adds, above the first case) the checklist, keeping existing ticks. */
    protected afterAppend(content: string): string {
        const testCases = this.parse(content);
        const checklist = [
            CHECKLIST_HEADING,
            '',
            ...testCases.map(
                testCase =>
                    `- [${testCase.tested ? 'x' : ' '}] #${testCase.id} ${testCase.module} › ${testCase.screens.join(', ')}: ${testCase.title}`,
            ),
            '',
        ];

        const lines = content.split('\n');
        const start = lines.findIndex(line => line.trim() === CHECKLIST_HEADING);
        if (start !== -1) {
            const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
            lines.splice(start, (next === -1 ? lines.length : next) - start, ...checklist);
        } else {
            const first = lines.findIndex(line => MarkdownLog.ENTRY_HEADING.test(line));
            lines.splice(first, 0, ...checklist);
        }
        return lines.join('\n');
    }

    private static ticked(content: string): Set<number> {
        const lines = content.split(/\r?\n/);
        const start = lines.findIndex(line => line.trim() === CHECKLIST_HEADING);
        const ids = new Set<number>();
        if (start === -1) return ids;

        for (const line of lines.slice(start + 1)) {
            if (line.startsWith('## ')) break;
            const item = CHECKLIST_ITEM.exec(line.trim());
            if (item && item[1] !== ' ') ids.add(Number(item[2]));
        }
        return ids;
    }

    /** Groups lines under their `### ` headings, keyed by the lower-cased heading. */
    private static subsections(lines: string[]): Map<string, string[]> {
        const groups = new Map<string, string[]>();
        let current: string[] | undefined;
        for (const line of lines) {
            const heading = /^### (.+)$/.exec(line);
            if (heading) groups.set(heading[1]!.trim().toLowerCase(), (current = []));
            else current?.push(line);
        }
        return groups;
    }
}
