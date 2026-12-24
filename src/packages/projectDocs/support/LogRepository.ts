import fs from 'fs';
import path from 'path';
import MarkdownLog from './MarkdownLog.ts';

/**
 * A log of numbered entries kept in one Markdown file. New entries are
 * appended at the end so the file reads in the order they were added.
 * Subclasses say how an entry is written and read, what search looks at,
 * and may rewrite the file after an append (the test case checklist).
 */
export default abstract class LogRepository<Entry extends {id: number}, NewEntry> {
    constructor(readonly file: string) {}

    protected abstract readonly header: string;
    protected abstract parse(content: string): Entry[];
    protected abstract serialize(entry: NewEntry & {id: number}): string;
    protected abstract searchTexts(entry: Entry): string[];

    protected afterAppend(content: string): string {
        return content;
    }

    all(): Entry[] {
        return this.parse(this.read());
    }

    create(input: NewEntry): Entry {
        const existing = this.read();
        const id = MarkdownLog.nextId(existing);
        const before = existing.trimEnd() || this.header.trimEnd();
        const content = this.afterAppend(`${before}\n\n${this.serialize({...input, id})}`);

        this.write(content);
        return this.parse(content).find(entry => entry.id === id)!;
    }

    search(query: string): Entry[] {
        return this.all().filter(entry => MarkdownLog.matches({query, id: entry.id, texts: this.searchTexts(entry)}));
    }

    protected read(): string {
        return fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf-8') : '';
    }

    protected write(content: string) {
        fs.mkdirSync(path.dirname(this.file), {recursive: true});
        fs.writeFileSync(this.file, content, 'utf-8');
    }
}
