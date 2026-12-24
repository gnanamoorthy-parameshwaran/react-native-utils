import path from 'path';
import DateUtil from '../support/DateUtil.ts';
import DecisionRepository from '../support/DecisionRepository.ts';
import ModuleRepository from '../support/ModuleRepository.ts';
import type Terminal from '../support/Terminal.ts';
import {DECISION_STATUSES} from '../types/Decision.ts';

type MakeDecisionOptions = {
    terminal: Terminal;
    /** The decision log Markdown file. */
    file: string;
    modulesFile: string;
    /** Suggested answer for "Who decided it?", usually `git config user.name`. */
    defaultAuthor?: string;
    today?: string;
};

/**
 * `make:decision`: asks for each field of a decision in turn and appends it to
 * the end of the decision log file. The module is picked from the shared
 * modules file (added with `make:module`), so the log never splits one module into two
 * spellings; with no modules yet it stops and says to add one.
 */
export default class MakeDecisionCommand {
    constructor(private readonly options: MakeDecisionOptions) {}

    async handle() {
        const {terminal, file, modulesFile, defaultAuthor, today = DateUtil.today()} = this.options;
        const repository = new DecisionRepository(file);
        const modules = new ModuleRepository(modulesFile).names();
        const dateError = (answer: string) => (DateUtil.isValid(answer) ? undefined : 'Enter a date as YYYY-MM-DD.');

        if (modules.length === 0) {
            terminal.error(`No modules in ${path.relative(process.cwd(), modulesFile)} yet. Add one with make:module first.`);
            process.exitCode = 1;
            return;
        }

        const module = await terminal.choice({question: 'Which module does this decision belong to?', options: modules});

        const title = await terminal.ask({question: 'What is the title of the decision?', required: true});
        const description = await terminal.textarea({question: 'Describe the decision and why it was made', required: true});
        const status = await terminal.choice({question: 'What is its status?', options: DECISION_STATUSES, defaultValue: 'proposed'});
        const decidedBy = await terminal.ask({question: 'Who decided it?', defaultValue: defaultAuthor, required: true});
        const decidedAt = await terminal.ask({
            question: 'When was it decided? (YYYY-MM-DD)',
            defaultValue: today,
            required: true,
            validate: dateError,
        });
        const approvedAt = await terminal.ask({
            question: 'When was it approved? (YYYY-MM-DD)',
            hint: status === 'approved' ? undefined : 'Leave blank if it has not been approved.',
            defaultValue: status === 'approved' ? today : undefined,
            validate: answer =>
                dateError(answer) ?? (answer < decidedAt ? `The approval date can't be before the decision date (${decidedAt}).` : undefined),
        });

        const decision = repository.create({module, title, description, status, decidedBy, decidedAt, approvedAt: approvedAt || undefined});
        terminal.info(`Decision #${decision.id} added to [${path.relative(process.cwd(), file)}:${decision.line}].`);
    }
}
