import LogRepository from './LogRepository.ts';
import MarkdownLog from './MarkdownLog.ts';
import type {Decision, NewDecision} from '../types/Decision.ts';

/**
 * The decision log (`docs/decisions.md` by default). Each decision is a
 * section with its fields as a list and the description below:
 *
 *     ## #3 Refresh tokens silently
 *
 *     - **Module:** Auth
 *     - **Status:** approved
 *     ...
 *
 *     Free-form description.
 */
export default class DecisionRepository extends LogRepository<Decision, NewDecision> {
    protected readonly header = '# Decision log\n';

    protected serialize(decision: NewDecision & {id: number}): string {
        const fields = [
            MarkdownLog.field({label: 'Module', value: decision.module}),
            MarkdownLog.field({label: 'Status', value: decision.status}),
            MarkdownLog.field({label: 'Decided by', value: decision.decidedBy}),
            MarkdownLog.field({label: 'Decided at', value: decision.decidedAt}),
            MarkdownLog.field({label: 'Approved at', value: decision.approvedAt}),
        ];
        return [`## #${decision.id} ${decision.title}`, '', ...fields, '', decision.description.trim(), ''].join('\n');
    }

    protected parse(content: string): Decision[] {
        return MarkdownLog.sections(content).map(({id, title, body, line}) => {
            const {values, rest} = MarkdownLog.fields(body);
            return {
                id,
                title,
                module: values.get('Module') ?? '',
                status: values.get('Status') ?? '',
                decidedBy: values.get('Decided by') ?? '',
                decidedAt: values.get('Decided at') ?? '',
                approvedAt: values.get('Approved at'),
                description: body.slice(rest).join('\n').trim(),
                line,
            };
        });
    }

    protected searchTexts(decision: Decision): string[] {
        return [decision.module, decision.title, decision.description, decision.status, decision.decidedBy];
    }
}
