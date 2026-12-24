import readline from 'readline';

type AskOptions = {
    question: string;
    defaultValue?: string;
    required?: boolean;
    /** Shown under the question, e.g. the values that already exist. */
    hint?: string;
    /** Returns an error message for an invalid answer. */
    validate?: (answer: string) => string | undefined;
};

type ChoiceOptions<T extends string> = {question: string; options: readonly T[]; defaultValue?: T; hint?: string};

type DropdownOptions<T extends string> = {options: readonly T[]; defaultValue?: T; multiple?: boolean; required?: boolean};

type Input = NodeJS.ReadableStream & {isTTY?: boolean; setRawMode?: (mode: boolean) => unknown};
type Output = NodeJS.WritableStream & {isTTY?: boolean; columns?: number};

const STYLES = {green: '32', yellow: '33', gray: '90', bold: '1', info: '44;37', warn: '43;30', error: '41;37'} as const;
const DROPDOWN_ROWS = 8;
const INPUT_ENDED = 'Input ended before every question was answered.';

/**
 * Asks questions and prints results in the style of Laravel's Artisan console:
 * a question with its default in brackets, an answer after ` > `, dropdowns
 * for choices (single or multiple) and `INFO` / `ERROR` badges.
 *
 * Line input goes through one readline interface and a line queue, so answers
 * piped in at once (scripts, tests) are not lost between questions. A choice is
 * an arrow-key dropdown in an interactive terminal; the readline interface is
 * closed while it is open, because readline would otherwise also consume the
 * keys. With piped input a choice falls back to a numbered list.
 */
export default class Terminal {
    private readonly input: Input;
    private readonly output: Output;
    /** True when both input and output are a terminal, so choices are dropdowns. */
    readonly interactive: boolean;
    private rl?: readline.Interface;
    private suspending = false;
    private readonly buffered: string[] = [];
    private waiting?: {resolve: (line: string) => void; reject: (error: Error) => void};
    private ended = false;

    constructor({input = process.stdin, output = process.stdout}: {input?: NodeJS.ReadableStream; output?: NodeJS.WritableStream} = {}) {
        this.input = input;
        this.output = output;
        this.interactive = Boolean(this.input.isTTY && this.output.isTTY);
        this.open();
    }

    async ask({question, defaultValue, required = false, hint, validate}: AskOptions): Promise<string> {
        while (true) {
            this.question({question, defaultValue, hint});
            const answer = (await this.readLine()).trim() || defaultValue || '';

            const error = !answer && required ? 'A value is required.' : answer ? validate?.(answer) : undefined;
            if (!error) return answer;
            this.error(error);
        }
    }

    /** Reads several lines; an empty line finishes the answer. */
    async textarea({question, required = false}: {question: string; required?: boolean}): Promise<string> {
        while (true) {
            this.question({question, hint: 'Press Enter on an empty line to finish.'});
            const lines: string[] = [];
            while (true) {
                const line = await this.readLine(lines.length ? ' . ' : ' > ');
                if (!line.trim()) break;
                lines.push(line.trimEnd());
            }

            const answer = lines.join('\n');
            if (answer || !required) return answer;
            this.error('A value is required.');
        }
    }

    /** A dropdown in an interactive terminal; otherwise accepts an option's number or its text (case-insensitive). */
    async choice<T extends string>({question, options, defaultValue, hint}: ChoiceOptions<T>): Promise<T> {
        if (this.interactive) {
            this.question({question, hint});
            return (await this.dropdown({options, defaultValue}))[0]!;
        }

        while (true) {
            this.question({question, defaultValue, hint});
            this.numbered(options);

            const answer = (await this.readLine()).trim();
            const selected = answer ? this.option({options, answer}) : defaultValue;
            if (selected !== undefined) return selected;
            this.error(`"${answer}" is not one of the options.`);
        }
    }

    /**
     * A dropdown where Space ticks several options in an interactive terminal;
     * otherwise accepts numbers or texts separated by commas. Answers keep the
     * order of `options`.
     */
    async multiChoice<T extends string>({
        question,
        options,
        hint,
        required = false,
    }: Omit<ChoiceOptions<T>, 'defaultValue'> & {required?: boolean}): Promise<T[]> {
        if (this.interactive) {
            this.question({question, hint});
            return this.dropdown({options, multiple: true, required});
        }

        while (true) {
            this.question({question, hint: hint ?? 'Separate several with commas.'});
            this.numbered(options);

            const answers = (await this.readLine())
                .split(',')
                .map(answer => answer.trim())
                .filter(Boolean);
            const unknown = answers.find(answer => this.option({options, answer}) === undefined);
            const selected = new Set(answers.map(answer => this.option({options, answer})));

            if (unknown !== undefined) this.error(`"${unknown}" is not one of the options.`);
            else if (required && selected.size === 0) this.error('Choose at least one.');
            else return options.filter(option => selected.has(option));
        }
    }

    line(text = '') {
        this.output.write(`${text}\n`);
    }

    info(message: string) {
        this.badge({style: 'info', label: 'INFO', message});
    }

    warn(message: string) {
        this.badge({style: 'warn', label: 'WARN', message});
    }

    error(message: string) {
        this.badge({style: 'error', label: 'ERROR', message});
    }

    /** Label and value joined by a dotted leader, like Artisan's `about` command. */
    details(rows: Array<[label: string, value: string]>) {
        const width = Math.min(this.output.columns || 80, 100) - 4;
        for (const [label, value] of rows) {
            const dots = '.'.repeat(Math.max(2, width - label.length - value.length - 2));
            this.line(`  ${label} ${this.style('gray', dots)} ${value}`);
        }
    }

    table({headers, rows}: {headers: string[]; rows: string[][]}) {
        const widths = headers.map((header, column) => Math.max(header.length, ...rows.map(row => (row[column] ?? '').length)));
        const border = `+${widths.map(width => '-'.repeat(width + 2)).join('+')}+`;
        const format = (cells: string[]) => `| ${cells.map((cell, column) => cell.padEnd(widths[column]!)).join(' | ')} |`;

        this.line(border);
        this.line(this.style('green', format(headers)));
        this.line(border);
        rows.forEach(row => this.line(format(row)));
        this.line(border);
    }

    style(name: keyof typeof STYLES, text: string): string {
        return this.output.isTTY && !process.env.NO_COLOR ? `\x1b[${STYLES[name]}m${text}\x1b[0m` : text;
    }

    close() {
        this.rl?.close();
    }

    private open(): readline.Interface {
        if (this.rl) return this.rl;

        const rl = readline.createInterface({input: this.input, output: this.output, terminal: this.interactive});
        rl.on('line', line => {
            const waiting = this.waiting;
            this.waiting = undefined;
            if (waiting) waiting.resolve(line);
            else this.buffered.push(line);
        });
        rl.on('close', () => {
            this.rl = undefined;
            if (this.suspending) return;
            this.ended = true;
            this.waiting?.reject(new Error(INPUT_ENDED));
            this.waiting = undefined;
        });
        rl.on('SIGINT', () => this.abort());

        this.rl = rl;
        return rl;
    }

    /** Closes the readline interface without treating it as the end of input. */
    private suspend() {
        this.suspending = true;
        this.rl?.close();
        this.suspending = false;
    }

    /**
     * Draws the options below the question and redraws them on every key:
     * ↑/↓ move, typing filters, Backspace/Esc edit the filter, Enter confirms.
     * With `multiple`, Space ticks the highlighted option (so the filter takes
     * no spaces). Once confirmed, the list collapses to ` > <answer>` like a
     * typed answer.
     */
    private dropdown<T extends string>({options, defaultValue, multiple = false, required = true}: DropdownOptions<T>): Promise<T[]> {
        this.suspend();
        readline.emitKeypressEvents(this.input);
        this.input.setRawMode?.(true);
        this.input.resume();
        this.output.write('\x1b[?25l');

        const width = (this.output.columns || 80) - 6;
        const ticked = new Set<T>();
        let filter = '';
        let cursor = defaultValue ? Math.max(0, options.indexOf(defaultValue)) : 0;
        let drawn = 0;
        let warning = '';

        const matches = () => options.filter(option => option.toLowerCase().includes(filter.toLowerCase()));
        const clear = () => drawn && this.output.write(`\x1b[${drawn}A\r\x1b[0J`);
        const draw = () => {
            const list = matches();
            cursor = Math.min(cursor, Math.max(0, list.length - 1));
            const first = Math.min(Math.max(0, cursor - Math.floor(DROPDOWN_ROWS / 2)), Math.max(0, list.length - DROPDOWN_ROWS));

            const rows = list.slice(first, first + DROPDOWN_ROWS).map((option, index) => {
                const text = option.length > width ? `${option.slice(0, width - 1)}…` : option;
                const box = multiple ? `${ticked.has(option) ? '◉' : '◯'} ` : '';
                return first + index === cursor ? ` ${this.style('green', `› ${box}${text}`)}` : `   ${box}${text}`;
            });
            if (list.length === 0) rows.push(`   ${this.style('gray', 'No matches')}`);

            const more = list.length > DROPDOWN_ROWS ? ` (${cursor + 1}/${list.length})` : '';
            const keys = multiple ? '↑/↓ to move, Space to tick, type to filter, Enter to confirm' : '↑/↓ to move, type to filter, Enter to select';
            const status = warning
                ? ` ${this.style('yellow', warning)}`
                : filter
                  ? ` ${this.style('yellow', `Filter: ${filter}`)}${more}`
                  : ` ${this.style('gray', `${keys}${more}`)}`;

            clear();
            this.output.write(`${[...rows, status].join('\n')}\n`);
            drawn = rows.length + 1;
        };

        return new Promise<T[]>(resolve => {
            const finish = (selected?: T[]) => {
                this.input.removeListener('keypress', onKeypress);
                this.input.setRawMode?.(false);
                this.input.pause();
                clear();
                this.output.write('\x1b[?25h');
                if (selected === undefined) return this.abort();
                this.line(` > ${selected.join(', ') || this.style('gray', '(none)')}`);
                resolve(selected);
            };

            const onKeypress = (text: string | undefined, key: readline.Key = {}) => {
                const list = matches();
                const current = list[cursor];
                warning = '';

                if (key.ctrl && key.name === 'c') {
                    finish();
                    return;
                }
                if (key.name === 'return' || key.name === 'enter') {
                    if (!multiple && current !== undefined) return finish([current]);
                    if (multiple && (ticked.size > 0 || !required)) return finish(options.filter(option => ticked.has(option)));
                    if (multiple) warning = 'Tick at least one with Space.';
                } else if (multiple && key.name === 'space') {
                    if (current !== undefined && !ticked.delete(current)) ticked.add(current);
                } else if (key.name === 'up') cursor = (cursor - 1 + list.length) % Math.max(1, list.length);
                else if (key.name === 'down') cursor = (cursor + 1) % Math.max(1, list.length);
                else if (key.name === 'backspace') filter = filter.slice(0, -1);
                else if (key.name === 'escape') filter = '';
                else if (text && !key.ctrl && !key.meta && text >= ' ' && text.length === 1) [filter, cursor] = [filter + text, 0];
                draw();
            };

            this.input.on('keypress', onKeypress);
            draw();
        });
    }

    private abort(): never {
        this.output.write('\x1b[?25h\n');
        this.close();
        process.exit(130);
    }

    private numbered(options: readonly string[]) {
        options.forEach((option, index) => this.line(`  [${this.style('yellow', String(index + 1))}] ${option}`));
    }

    private option<T extends string>({options, answer}: {options: readonly T[]; answer: string}): T | undefined {
        return /^\d+$/.test(answer) ? options[Number(answer) - 1] : options.find(option => option.toLowerCase() === answer.toLowerCase());
    }

    private question({question, defaultValue, hint}: {question: string; defaultValue?: string; hint?: string}) {
        const suffix = defaultValue ? ` [${this.style('yellow', defaultValue)}]` : '';
        this.line();
        this.line(` ${this.style('green', question)}${suffix}:`);
        if (hint) this.line(` ${this.style('gray', hint)}`);
    }

    private badge({style, label, message}: {style: keyof typeof STYLES; label: string; message: string}) {
        this.line();
        this.line(` ${this.style(style, ` ${label} `)} ${message}`);
    }

    private readLine(prompt = ' > '): Promise<string> {
        const line = this.buffered.shift();
        if (line === undefined && this.ended) return Promise.reject(new Error(INPUT_ENDED));

        if (this.ended) {
            this.output.write(prompt);
        } else {
            const rl = this.open();
            rl.setPrompt(prompt);
            rl.prompt();
        }

        if (line !== undefined) return Promise.resolve(this.echo(line));
        return new Promise((resolve, reject) => {
            this.waiting = {resolve: answer => resolve(this.echo(answer)), reject};
        });
    }

    /** Piped answers are not echoed by readline, so end the prompt line ourselves. */
    private echo(line: string): string {
        if (!this.interactive) this.output.write(`${line}\n`);
        return line;
    }
}
