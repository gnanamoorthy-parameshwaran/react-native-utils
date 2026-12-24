import path from 'path';
import ModuleRepository from '../support/ModuleRepository.ts';
import type Terminal from '../support/Terminal.ts';

/**
 * `make:module [name]`: adds a module to the shared modules file, which the
 * decision and test case commands offer as a dropdown. Asks for the name when
 * none is given; a name that already exists (ignoring case) is rejected.
 */
export default class MakeModuleCommand {
    constructor(private readonly options: {terminal: Terminal; modulesFile: string}) {}

    async handle(words: string[] = []) {
        const {terminal, modulesFile} = this.options;
        const modules = new ModuleRepository(modulesFile);
        const names = modules.names();
        const duplicate = (name: string) => (modules.find(name) ? `The module "${name}" already exists.` : undefined);

        let name = words.join(' ').trim();
        if (name && duplicate(name)) {
            terminal.error(duplicate(name)!);
            process.exitCode = 1;
            return;
        }

        name ||= await terminal.ask({
            question: 'What is the name of the module?',
            hint: names.length ? `Existing: ${names.join(', ')}` : undefined,
            required: true,
            validate: duplicate,
        });

        modules.addModule(name);
        terminal.info(`Module [${name}] added to [${path.relative(process.cwd(), modulesFile)}].`);
    }
}
