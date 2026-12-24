import path from 'path';
import ModuleRepository from '../support/ModuleRepository.ts';
import type Terminal from '../support/Terminal.ts';

/**
 * `make:screen [name]`: adds a screen to a module in the shared modules file.
 * The module is picked from a dropdown; the name is asked when none is given.
 * A screen that already exists in that module (ignoring case) is rejected.
 */
export default class MakeScreenCommand {
    constructor(private readonly options: {terminal: Terminal; modulesFile: string}) {}

    async handle(words: string[] = []) {
        const {terminal, modulesFile} = this.options;
        const modules = new ModuleRepository(modulesFile);

        if (modules.names().length === 0) {
            terminal.error(`No modules in ${path.relative(process.cwd(), modulesFile)} yet. Add one with make:module first.`);
            process.exitCode = 1;
            return;
        }

        const module = modules.find(await terminal.choice({question: 'Which module is the screen in?', options: modules.names()}))!;
        const duplicate = (name: string) =>
            module.screens.some(screen => ModuleRepository.same(screen, name)) ? `The screen "${name}" already exists in ${module.name}.` : undefined;

        let name = words.join(' ').trim();
        if (name && duplicate(name)) {
            terminal.error(duplicate(name)!);
            process.exitCode = 1;
            return;
        }

        name ||= await terminal.ask({
            question: 'What is the name of the screen?',
            hint: module.screens.length ? `Existing: ${module.screens.join(', ')}` : undefined,
            required: true,
            validate: duplicate,
        });

        modules.addScreen({module: module.name, screen: name});
        terminal.info(`Screen [${name}] added to ${module.name} in [${path.relative(process.cwd(), modulesFile)}].`);
    }
}
