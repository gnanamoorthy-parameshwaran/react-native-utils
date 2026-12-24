#!/usr/bin/env node
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {execSync} from 'child_process';
import FindDecisionCommand from '../packages/projectDocs/commands/FindDecisionCommand.ts';
import FindTestCaseCommand from '../packages/projectDocs/commands/FindTestCaseCommand.ts';
import MakeDecisionCommand from '../packages/projectDocs/commands/MakeDecisionCommand.ts';
import MakeModuleCommand from '../packages/projectDocs/commands/MakeModuleCommand.ts';
import MakeScreenCommand from '../packages/projectDocs/commands/MakeScreenCommand.ts';
import MakeTestCaseCommand from '../packages/projectDocs/commands/MakeTestCaseCommand.ts';
import Terminal from '../packages/projectDocs/support/Terminal.ts';
import GeneratorManager from '../packages/generateAPI/generators/GeneratorManager.ts';
import ConfigLoader from '../packages/generateAPI/support/ConfigLoader.ts';
import SkillInstaller from '../packages/generateAPI/support/SkillInstaller.ts';
import type {ClientGeneratorConfig} from '../packages/generateAPI/types/Config.ts';
import type {OpenAPI} from '../packages/generateAPI/types/OpenAPISpec.ts';

const PROJECT_DOCS_SUBCOMMANDS = ['make:module', 'make:screen', 'make:decision', 'find:decision', 'make:test-case', 'find:test-case'] as const;
type ProjectDocsSubcommand = (typeof PROJECT_DOCS_SUBCOMMANDS)[number];

async function downloadSpecToTempFile(specUrl: string): Promise<string> {
    const response = await fetch(specUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch OpenAPI spec from ${specUrl}: ${response.status} ${response.statusText}`);
    }

    const tempPath = path.join(os.tmpdir(), `openapi-spec-${crypto.randomUUID()}.json`);
    fs.writeFileSync(tempPath, await response.text(), 'utf-8');
    return tempPath;
}

async function generateClient(args: string[]) {
    const configFlagIndex = args.indexOf('--config');
    const configPath = configFlagIndex !== -1 ? args[configFlagIndex + 1] : './client-generator.config.json';

    const config = ConfigLoader.load(configPath);
    const tempSpecPath = await downloadSpecToTempFile(config.specUrl);

    try {
        const spec = JSON.parse(fs.readFileSync(tempSpecPath, 'utf-8')) as OpenAPI;
        await new GeneratorManager(spec, config).generate();
    } finally {
        fs.rmSync(tempSpecPath, {force: true});
    }

    if (config.formatCommand) formatGeneratedOutput(config);
}

function formatGeneratedOutput(config: ClientGeneratorConfig) {
    const targets = [...new Set([config.clientOutputDir, config.typeOutputDir])];
    const command = `${config.formatCommand} ${targets.join(' ')}`;
    try {
        execSync(command, {cwd: config.rootDir, stdio: 'inherit'});
    } catch (error) {
        console.error(
            `Warning: formatCommand failed (${command}). Generated files were written unformatted.`,
            error instanceof Error ? error.message : error,
        );
    }
}

function addSkill(args: string[]) {
    const dirFlagIndex = args.indexOf('--dir');
    const skillsDir = dirFlagIndex !== -1 ? args[dirFlagIndex + 1] : '.claude/skills';
    if (!skillsDir) throw new Error('--dir needs a path, e.g. --dir .claude/skills');

    const destination = new SkillInstaller().install(skillsDir);
    console.log(`Installed the ${SkillInstaller.SKILL_NAME} skill to ${path.relative(process.cwd(), destination) || destination}.`);
    console.log('Commit it so everyone on the project gets it, and re-run this command after upgrading the package.');
}

/**
 * Runs the project docs commands. `--file` picks the log the command works on
 * (default docs/decisions.md or docs/test-cases.md) and `--modules` the shared
 * modules file (default docs/modules.md); other arguments are the name or
 * search words.
 */
async function runProjectDocsCommand({subcommand, args}: {subcommand: ProjectDocsSubcommand; args: string[]}) {
    const flags = {file: '', modules: 'docs/modules.md'};
    const words: string[] = [];
    for (let index = 0; index < args.length; index++) {
        const flag = args[index]!.replace(/^--/, '');
        if (args[index]!.startsWith('--') && flag in flags) {
            const value = args[++index];
            if (!value) throw new Error(`--${flag} needs a path, e.g. --${flag} docs/${flag === 'modules' ? 'modules' : 'decisions'}.md`);
            flags[flag as keyof typeof flags] = value;
        } else words.push(args[index]!);
    }

    const terminal = new Terminal();
    const modulesFile = path.resolve(flags.modules);
    const logFile = (fallback: string) => path.resolve(flags.file || fallback);
    const defaultAuthor = gitUserName();

    try {
        switch (subcommand) {
            case 'make:module':
                return await new MakeModuleCommand({terminal, modulesFile}).handle(words);
            case 'make:screen':
                return await new MakeScreenCommand({terminal, modulesFile}).handle(words);
            case 'make:decision':
                return await new MakeDecisionCommand({terminal, file: logFile('docs/decisions.md'), modulesFile, defaultAuthor}).handle();
            case 'find:decision':
                return await new FindDecisionCommand({terminal, file: logFile('docs/decisions.md')}).handle(words);
            case 'make:test-case':
                return await new MakeTestCaseCommand({terminal, file: logFile('docs/test-cases.md'), modulesFile, defaultAuthor}).handle();
            case 'find:test-case':
                return await new FindTestCaseCommand({terminal, file: logFile('docs/test-cases.md')}).handle(words);
        }
    } finally {
        terminal.close();
    }
}

function gitUserName(): string | undefined {
    try {
        return execSync('git config user.name', {encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore']}).trim() || undefined;
    } catch {
        return os.userInfo().username;
    }
}

function printUsage() {
    console.log('Usage:');
    console.log('  react-native-utils generate-client [--config <path>]');
    console.log('  react-native-utils add-skill [--dir <skills directory, default .claude/skills>]');
    console.log('  react-native-utils make:module [name] [--modules <path, default docs/modules.md>]');
    console.log('  react-native-utils make:screen [name] [--modules <path>]');
    console.log('  react-native-utils make:decision [--file <path, default docs/decisions.md>] [--modules <path>]');
    console.log('  react-native-utils find:decision [search words] [--file <path>]');
    console.log('  react-native-utils make:test-case [--file <path, default docs/test-cases.md>] [--modules <path>]');
    console.log('  react-native-utils find:test-case [search words] [--file <path>]');
}

async function main() {
    const [subcommand, ...rest] = process.argv.slice(2);

    if (subcommand === 'generate-client') {
        await generateClient(rest);
        console.log('Client generation complete.');
        return;
    }

    if (subcommand === 'add-skill') {
        addSkill(rest);
        return;
    }

    if (PROJECT_DOCS_SUBCOMMANDS.includes(subcommand as ProjectDocsSubcommand)) {
        await runProjectDocsCommand({subcommand: subcommand as ProjectDocsSubcommand, args: rest});
        return;
    }

    printUsage();
    if (subcommand) process.exitCode = 1;
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
