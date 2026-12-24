/** A `## #<id> <title>` section of a log file, with its lines after the heading. */
export type LogSection = {id: number; title: string; body: string[]; line: number};

const ENTRY_HEADING = /^## #(\d+) (.*)$/;
const FIELD = /^- \*\*(.+?):\*\* (.*)$/;

/**
 * Shared Markdown shape of the decision and test case logs. Each entry is a
 * `## #<id> <title>` section that runs to the next `## ` heading, starting
 * with a `- **Label:** value` field list. Text above the first entry and other
 * `## ` sections (such as the test case checklist) are left to their owners.
 */
export default class MarkdownLog {
    static readonly ENTRY_HEADING = ENTRY_HEADING;

    static sections(content: string): LogSection[] {
        const lines = content.split(/\r?\n/);
        const headings = lines.flatMap((line, index) => (line.startsWith('## ') ? [index] : []));

        return headings.flatMap(start => {
            const match = ENTRY_HEADING.exec(lines[start]!);
            if (!match) return [];
            const end = headings.find(index => index > start) ?? lines.length;
            return [{id: Number(match[1]), title: match[2]!.trim(), body: lines.slice(start + 1, end), line: start + 1}];
        });
    }

    /** Reads the leading field list; `-` reads as no value. Returns the fields and the index where the rest begins. */
    static fields(body: string[]): {values: Map<string, string>; rest: number} {
        const values = new Map<string, string>();
        let rest = 0;
        for (const [index, line] of body.entries()) {
            const field = FIELD.exec(line);
            if (field) {
                if (field[2]!.trim() !== '-') values.set(field[1]!, field[2]!.trim());
                rest = index + 1;
            } else if (line.trim() && rest > 0) break;
        }
        return {values, rest};
    }

    static field({label, value}: {label: string; value?: string}): string {
        return `- **${label}:** ${value || '-'}`;
    }

    /** Next id: the highest existing one plus one. */
    static nextId(content: string): number {
        return Math.max(0, ...MarkdownLog.sections(content).map(section => section.id)) + 1;
    }

    /**
     * Case-insensitive search where every word must appear in one of the
     * entry's texts. A word written as an id (`#3`, `0003`) also matches that
     * entry. A blank query matches everything.
     */
    static matches({query, id, texts}: {query: string; id: number; texts: string[]}): boolean {
        const haystack = texts.join(' ').toLowerCase();
        return query
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean)
            .every(word => (/^#?\d+$/.test(word) && Number(word.replace('#', '')) === id) || haystack.includes(word));
    }
}
