import fs from 'fs';
import path from 'path';

export type Module = {name: string; screens: string[]};

const HEADER = '# Modules';

/**
 * The modules and their screens, shared by the decision and test case logs,
 * in one Markdown file (`docs/modules.md` by default): each module is a
 * `## <name>` heading with its screens as a bullet list. Modules and screens
 * are kept sorted; names are unique ignoring case (screens per module). The
 * file is rewritten on every change, so other text added to it is not kept.
 */
export default class ModuleRepository {
    constructor(readonly file: string) {}

    all(): Module[] {
        const modules: Module[] = [];
        for (const line of this.read().split(/\r?\n/)) {
            const heading = /^## (.+)$/.exec(line);
            const screen = /^[-*] (.+)$/.exec(line.trim());
            if (heading) modules.push({name: heading[1]!.trim(), screens: []});
            else if (screen && modules.length) modules[modules.length - 1]!.screens.push(screen[1]!.trim());
        }
        return modules;
    }

    names(): string[] {
        return this.all().map(module => module.name);
    }

    find(name: string): Module | undefined {
        return this.all().find(module => ModuleRepository.same(module.name, name));
    }

    addModule(name: string) {
        const modules = this.all();
        if (modules.some(module => ModuleRepository.same(module.name, name))) throw new Error(`The module "${name}" already exists.`);
        this.save([...modules, {name, screens: []}]);
    }

    addScreen({module, screen}: {module: string; screen: string}) {
        const modules = this.all();
        const target = modules.find(existing => ModuleRepository.same(existing.name, module));
        if (!target) throw new Error(`The module "${module}" does not exist.`);
        if (target.screens.some(existing => ModuleRepository.same(existing, screen))) {
            throw new Error(`The screen "${screen}" already exists in ${target.name}.`);
        }
        target.screens.push(screen);
        this.save(modules);
    }

    static same(a: string, b: string): boolean {
        return a.toLowerCase() === b.toLowerCase();
    }

    private save(modules: Module[]) {
        const byName = (a: string, b: string) => a.localeCompare(b);
        const sections = [...modules]
            .sort((a, b) => byName(a.name, b.name))
            .map(module =>
                [`## ${module.name}`, ...(module.screens.length ? ['', ...[...module.screens].sort(byName).map(screen => `- ${screen}`)] : [])].join(
                    '\n',
                ),
            );

        fs.mkdirSync(path.dirname(this.file), {recursive: true});
        fs.writeFileSync(this.file, `${[HEADER, ...sections].join('\n\n')}\n`, 'utf-8');
    }

    private read(): string {
        return fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf-8') : '';
    }
}
