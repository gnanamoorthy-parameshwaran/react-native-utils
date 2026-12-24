import path from 'path';
import DecisionRepository from '../support/DecisionRepository.ts';
import type Terminal from '../support/Terminal.ts';
import type {Decision} from '../types/Decision.ts';

/**
 * `find:decision [words...]`: searches the decision log file and shows a decision in
 * full. Without words it asks what to look for; with several matches it lists
 * them and asks which one to open.
 */
export default class FindDecisionCommand {
    constructor(private readonly options: {terminal: Terminal; file: string}) {}

    async handle(words: string[] = []) {
        const {terminal, file} = this.options;
        const repository = new DecisionRepository(file);

        if (repository.all().length === 0) {
            terminal.warn(`No decisions found in ${path.relative(process.cwd(), file)}. Add one with make:decision.`);
            return;
        }

        const query =
            words.join(' ') ||
            (await terminal.ask({
                question: 'What are you looking for?',
                hint: 'A module, a word from the title or text, or an id. Leave blank to list all.',
            }));
        const matches = repository.search(query);

        if (matches.length === 0) {
            terminal.warn(`No decision matches "${query}".`);
            return;
        }

        const decision = matches.length === 1 ? matches[0]! : await this.pick(matches);
        this.show(decision);
    }

    private async pick(matches: Decision[]): Promise<Decision> {
        const {terminal} = this.options;

        terminal.line();
        terminal.table({
            headers: ['ID', 'Module', 'Title', 'Status', 'Decided at'],
            rows: matches.map(decision => [`#${decision.id}`, decision.module, decision.title, decision.status, decision.decidedAt]),
        });

        const labels = matches.map(decision => `#${decision.id} ${decision.module}: ${decision.title}`);
        const selected = await terminal.choice({question: 'Which decision do you want to see?', options: labels});
        return matches[labels.indexOf(selected)]!;
    }

    private show(decision: Decision) {
        const {terminal, file} = this.options;

        terminal.line();
        terminal.line(`  ${terminal.style('bold', `#${decision.id} ${decision.title}`)}`);
        terminal.line();
        terminal.details([
            ['Module', decision.module],
            ['Status', decision.status],
            ['Decided by', decision.decidedBy],
            ['Decided at', decision.decidedAt],
            ['Approved at', decision.approvedAt ?? '-'],
            ['Location', `${path.relative(process.cwd(), file)}:${decision.line}`],
        ]);
        terminal.line();
        decision.description.split('\n').forEach(line => terminal.line(`  ${line}`));
        terminal.line();
    }
}
